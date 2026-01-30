"""API routes for contacts."""
import csv
import io
from typing import Optional, List
from fastapi import APIRouter, Depends, HTTPException, Query, UploadFile, File
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session
from sqlalchemy import or_, func
from datetime import date

from database import get_db
from models import Contact
from schemas import (
    ContactCreate,
    ContactUpdate,
    ContactResponse,
    ContactListResponse,
    DuplicateCheckResponse,
    PotentialDuplicate,
    ContactStatus,
    CSVImportPreview,
    CSVImportRequest,
    CSVImportResult,
    CSVImportRowResult,
    BulkDeleteRequest,
    BulkDeleteResult,
    BulkUpdateRequest,
    BulkUpdateResult,
)
from duplicate_detection import check_for_duplicates, check_exact_email_match

router = APIRouter(prefix="/api/contacts", tags=["contacts"])


@router.get("", response_model=ContactListResponse)
def list_contacts(
    page: int = Query(1, ge=1, description="Page number"),
    page_size: int = Query(50, ge=1, le=10000, description="Items per page"),
    sort_by: str = Query("updated_at", description="Field to sort by"),
    sort_order: str = Query("desc", regex="^(asc|desc)$", description="Sort order"),
    status: Optional[ContactStatus] = Query(None, description="Filter by status"),
    owner: Optional[str] = Query(None, description="Filter by owner"),
    company: Optional[str] = Query(None, description="Filter by company (partial match)"),
    search: Optional[str] = Query(None, description="Search across multiple fields"),
    db: Session = Depends(get_db),
):
    """
    List all contacts with sorting, filtering, and pagination.

    - **page**: Page number (default: 1)
    - **page_size**: Items per page (default: 50, max: 100)
    - **sort_by**: Field to sort by (default: updated_at)
    - **sort_order**: asc or desc (default: desc)
    - **status**: Filter by contact status
    - **owner**: Filter by owner (exact match)
    - **company**: Filter by company (partial match)
    - **search**: Search across email, company, primary_contact, and notes
    """
    query = db.query(Contact)

    # Apply filters
    if status:
        query = query.filter(Contact.status == status)
    if owner:
        query = query.filter(Contact.owner == owner)
    if company:
        query = query.filter(Contact.company.ilike(f"%{company}%"))
    if search:
        search_pattern = f"%{search}%"
        query = query.filter(
            or_(
                Contact.email.ilike(search_pattern),
                Contact.company.ilike(search_pattern),
                Contact.primary_contact.ilike(search_pattern),
                Contact.notes.ilike(search_pattern),
            )
        )

    # Get total count
    total = query.count()

    # Apply sorting
    sort_column = getattr(Contact, sort_by, Contact.updated_at)
    if sort_order == "desc":
        sort_column = sort_column.desc()
    query = query.order_by(sort_column)

    # Apply pagination
    offset = (page - 1) * page_size
    contacts = query.offset(offset).limit(page_size).all()

    return ContactListResponse(
        contacts=contacts,
        total=total,
        page=page,
        page_size=page_size,
    )


@router.get("/check-duplicate", response_model=DuplicateCheckResponse)
def check_duplicate(
    email: Optional[str] = Query(None, description="Email to check"),
    company: Optional[str] = Query(None, description="Company to check"),
    primary_contact: Optional[str] = Query(None, description="Contact name to check"),
    linkedin: Optional[str] = Query(None, description="LinkedIn URL to check"),
    exclude_id: Optional[int] = Query(None, description="Contact ID to exclude from check"),
    fuzzy_threshold: float = Query(0.7, ge=0.0, le=1.0, description="Minimum similarity score for fuzzy matches"),
    db: Session = Depends(get_db),
):
    """
    Check if a contact might be a duplicate.

    Returns potential matches based on:
    - Exact email match (blocks creation)
    - Exact LinkedIn URL match (blocks creation)
    - Similar company + contact name using fuzzy matching (warning with similarity scores)

    The response includes:
    - is_duplicate: True if any potential matches found
    - has_blocking_match: True if exact email or LinkedIn match found (should prevent creation)
    - potential_matches: List of matches with similarity scores and match types

    Use exclude_id when editing an existing contact to exclude itself from results.
    """
    if not email and not company and not primary_contact and not linkedin:
        raise HTTPException(
            status_code=400,
            detail="At least one of email, company, primary_contact, or linkedin must be provided"
        )

    # Use empty string for email if not provided (email check will be skipped)
    check_email = email or ""

    duplicates = check_for_duplicates(
        db=db,
        email=check_email,
        company=company,
        primary_contact=primary_contact,
        linkedin=linkedin,
        exclude_id=exclude_id,
        fuzzy_threshold=fuzzy_threshold
    )

    # Convert to response format
    potential_matches = [
        PotentialDuplicate(
            contact=ContactResponse.model_validate(dup.contact),
            match_type=dup.match_type,
            similarity_score=dup.similarity_score,
            reason=dup.reason,
            should_block=dup.should_block
        )
        for dup in duplicates
    ]

    has_blocking = any(dup.should_block for dup in duplicates)

    # Build match reason summary
    if not duplicates:
        match_reason = None
    elif has_blocking:
        blocking_reasons = [d.reason for d in duplicates if d.should_block]
        match_reason = "Blocking: " + "; ".join(blocking_reasons)
    else:
        match_reason = "Potential matches found with similar company/contact name"

    return DuplicateCheckResponse(
        is_duplicate=len(duplicates) > 0,
        has_blocking_match=has_blocking,
        potential_matches=potential_matches,
        match_reason=match_reason
    )


@router.get("/{contact_id}", response_model=ContactResponse)
def get_contact(contact_id: int, db: Session = Depends(get_db)):
    """
    Get a single contact by ID.

    Raises 404 if contact not found.
    """
    contact = db.query(Contact).filter(Contact.id == contact_id).first()
    if not contact:
        raise HTTPException(status_code=404, detail="Contact not found")
    return contact


@router.post("", response_model=ContactResponse, status_code=201)
def create_contact(contact_data: ContactCreate, db: Session = Depends(get_db)):
    """
    Create a new contact with smart duplicate detection.

    Duplicate detection behavior:
    - Exact email match: Returns 409 Conflict (blocked, cannot override)
    - Exact LinkedIn match: Returns 409 Conflict (blocked, cannot override)
    - Similar company + name (fuzzy match): Returns 409 with warning and potential duplicates
      - Can be overridden by setting force_create=true in the request

    The response for duplicate detection includes:
    - detail: Description of the duplicate issue
    - duplicate_type: 'blocking' (cannot override) or 'warning' (can force create)
    - potential_duplicates: List of matching contacts with similarity scores
    """
    # Check for duplicates
    duplicates = check_for_duplicates(
        db=db,
        email=contact_data.email,
        company=contact_data.company,
        primary_contact=contact_data.primary_contact,
        linkedin=contact_data.linkedin,
        fuzzy_threshold=0.7
    )

    if duplicates:
        has_blocking = any(dup.should_block for dup in duplicates)

        # Convert to response format
        potential_duplicates = [
            {
                "contact": ContactResponse.model_validate(dup.contact).model_dump(mode='json'),
                "match_type": dup.match_type,
                "similarity_score": dup.similarity_score,
                "reason": dup.reason,
                "should_block": dup.should_block
            }
            for dup in duplicates
        ]

        if has_blocking:
            # Exact email or LinkedIn match - cannot be overridden
            blocking_reasons = [d.reason for d in duplicates if d.should_block]
            raise HTTPException(
                status_code=409,
                detail={
                    "message": "Cannot create contact: exact duplicate found",
                    "duplicate_type": "blocking",
                    "reasons": blocking_reasons,
                    "potential_duplicates": potential_duplicates
                }
            )

        # Fuzzy matches only - can be overridden with force_create
        if not contact_data.force_create:
            raise HTTPException(
                status_code=409,
                detail={
                    "message": "Potential duplicates found. Set force_create=true to proceed.",
                    "duplicate_type": "warning",
                    "potential_duplicates": potential_duplicates
                }
            )

    # Create the contact (exclude force_create from model)
    contact_dict = contact_data.model_dump(exclude={'force_create'})
    contact = Contact(**contact_dict)
    db.add(contact)
    db.commit()
    db.refresh(contact)
    return contact


@router.put("/{contact_id}", response_model=ContactResponse)
def update_contact(
    contact_id: int,
    contact_data: ContactUpdate,
    db: Session = Depends(get_db),
):
    """
    Update an existing contact.

    Only provided fields will be updated.
    Returns 404 if contact not found.
    Returns 409 if email or LinkedIn change would create a duplicate.
    """
    contact = db.query(Contact).filter(Contact.id == contact_id).first()
    if not contact:
        raise HTTPException(status_code=404, detail="Contact not found")

    update_data = contact_data.model_dump(exclude_unset=True)

    # Check for email uniqueness if email is being changed
    if "email" in update_data and update_data["email"]:
        if update_data["email"].lower() != contact.email.lower():
            from duplicate_detection import check_exact_email_match
            existing = check_exact_email_match(db, update_data["email"], exclude_id=contact_id)
            if existing:
                raise HTTPException(
                    status_code=409,
                    detail=f"Contact with email '{update_data['email']}' already exists"
                )

    # Check for LinkedIn uniqueness if LinkedIn is being changed
    if "linkedin" in update_data and update_data["linkedin"]:
        from duplicate_detection import check_exact_linkedin_match, normalize_linkedin_url
        current_normalized = normalize_linkedin_url(contact.linkedin)
        new_normalized = normalize_linkedin_url(update_data["linkedin"])
        if new_normalized and new_normalized != current_normalized:
            existing = check_exact_linkedin_match(db, update_data["linkedin"], exclude_id=contact_id)
            if existing:
                raise HTTPException(
                    status_code=409,
                    detail=f"Contact with LinkedIn URL '{update_data['linkedin']}' already exists"
                )

    for field, value in update_data.items():
        setattr(contact, field, value)

    db.commit()
    db.refresh(contact)
    return contact


@router.delete("/{contact_id}", status_code=204)
def delete_contact(contact_id: int, db: Session = Depends(get_db)):
    """
    Delete a contact.

    Returns 404 if contact not found.
    Returns 204 No Content on success.
    """
    contact = db.query(Contact).filter(Contact.id == contact_id).first()
    if not contact:
        raise HTTPException(status_code=404, detail="Contact not found")

    db.delete(contact)
    db.commit()
    return None


# CSV field mapping - maps common CSV header variations to CRM fields
CSV_HEADER_MAPPINGS = {
    # Status variations
    'status': 'status',
    'contact status': 'status',
    'lead status': 'status',
    # Owner variations
    'owner': 'owner',
    'sales rep': 'owner',
    'assigned to': 'owner',
    'account owner': 'owner',
    # Company variations
    'company': 'company',
    'company name': 'company',
    'organization': 'company',
    'account': 'company',
    'account name': 'company',
    # Primary contact variations
    'primary contact': 'primary_contact',
    'primary_contact': 'primary_contact',
    'contact name': 'primary_contact',
    'name': 'primary_contact',
    'full name': 'primary_contact',
    'contact': 'primary_contact',
    # Role variations
    'role': 'role',
    'title': 'role',
    'job title': 'role',
    'position': 'role',
    # Email variations
    'email': 'email',
    'email address': 'email',
    'e-mail': 'email',
    # LinkedIn variations
    'linkedin': 'linkedin',
    'linkedin url': 'linkedin',
    'linkedin profile': 'linkedin',
    # Other contacts variations
    'other contacts': 'other_contacts_1',
    'other contacts 1': 'other_contacts_1',
    'other_contacts_1': 'other_contacts_1',
    'additional contacts': 'other_contacts_1',
    'other contacts 2': 'other_contacts_2',
    'other_contacts_2': 'other_contacts_2',
    # Last interaction variations
    'last interaction': 'last_interaction',
    'last_interaction': 'last_interaction',
    'last contact': 'last_interaction',
    'last contacted': 'last_interaction',
    'last activity': 'last_interaction',
    # Notes variations
    'notes': 'notes',
    'comments': 'notes',
    'description': 'notes',
    # Sales Navigator variations
    'sales navigator person': 'sales_navigator_person',
    'sales_navigator_person': 'sales_navigator_person',
    'sn person': 'sales_navigator_person',
    'sales navigator company': 'sales_navigator_company',
    'sales_navigator_company': 'sales_navigator_company',
    'sn company': 'sales_navigator_company',
}

# CRM fields available for mapping
CRM_FIELDS = [
    'status', 'owner', 'company', 'primary_contact', 'role', 'email',
    'linkedin', 'other_contacts_1', 'other_contacts_2', 'last_interaction',
    'notes', 'sales_navigator_person', 'sales_navigator_company'
]

# CSV export headers (display names)
CSV_EXPORT_HEADERS = {
    'status': 'Status',
    'owner': 'Owner',
    'company': 'Company',
    'primary_contact': 'Primary Contact',
    'role': 'Role',
    'email': 'Email',
    'linkedin': 'LinkedIn',
    'other_contacts_1': 'Other Contacts',
    'other_contacts_2': 'Other Contacts 2',
    'last_interaction': 'Last Interaction',
    'notes': 'Notes',
    'sales_navigator_person': 'Sales Navigator Person',
    'sales_navigator_company': 'Sales Navigator Company',
}


def auto_detect_mapping(headers: List[str]) -> dict:
    """Auto-detect mapping from CSV headers to CRM fields."""
    mapping = {}
    used_crm_fields = set()

    for header in headers:
        normalized = header.lower().strip()
        if normalized in CSV_HEADER_MAPPINGS:
            crm_field = CSV_HEADER_MAPPINGS[normalized]
            if crm_field not in used_crm_fields:
                mapping[header] = crm_field
                used_crm_fields.add(crm_field)
            else:
                mapping[header] = None  # Skip duplicate mappings
        else:
            mapping[header] = None  # No auto-detection

    return mapping


def parse_date(value: str) -> Optional[date]:
    """Parse various date formats to date object."""
    if not value or not value.strip():
        return None

    value = value.strip()

    # Common date formats
    formats = [
        '%Y-%m-%d',      # 2024-01-15
        '%m/%d/%Y',      # 01/15/2024
        '%d/%m/%Y',      # 15/01/2024
        '%m-%d-%Y',      # 01-15-2024
        '%d-%m-%Y',      # 15-01-2024
        '%Y/%m/%d',      # 2024/01/15
        '%B %d, %Y',     # January 15, 2024
        '%b %d, %Y',     # Jan 15, 2024
        '%d %B %Y',      # 15 January 2024
        '%d %b %Y',      # 15 Jan 2024
    ]

    from datetime import datetime
    for fmt in formats:
        try:
            return datetime.strptime(value, fmt).date()
        except ValueError:
            continue

    return None


@router.get("/export/csv")
def export_contacts_csv(
    status: Optional[ContactStatus] = Query(None, description="Filter by status"),
    owner: Optional[str] = Query(None, description="Filter by owner"),
    company: Optional[str] = Query(None, description="Filter by company"),
    search: Optional[str] = Query(None, description="Search filter"),
    db: Session = Depends(get_db),
):
    """
    Export contacts to CSV file.

    Supports the same filters as the list endpoint.
    Returns a downloadable CSV file with UTF-8 encoding.
    """
    query = db.query(Contact)

    # Apply filters
    if status:
        query = query.filter(Contact.status == status)
    if owner:
        query = query.filter(Contact.owner == owner)
    if company:
        query = query.filter(Contact.company.ilike(f"%{company}%"))
    if search:
        search_pattern = f"%{search}%"
        query = query.filter(
            or_(
                Contact.email.ilike(search_pattern),
                Contact.company.ilike(search_pattern),
                Contact.primary_contact.ilike(search_pattern),
                Contact.notes.ilike(search_pattern),
            )
        )

    contacts = query.order_by(Contact.updated_at.desc()).all()

    # Create CSV in memory
    output = io.StringIO()
    writer = csv.writer(output)

    # Write header row with display names
    headers = list(CSV_EXPORT_HEADERS.values())
    writer.writerow(headers)

    # Write data rows
    field_keys = list(CSV_EXPORT_HEADERS.keys())
    for contact in contacts:
        row = []
        for key in field_keys:
            value = getattr(contact, key, None)
            if value is None:
                row.append('')
            elif isinstance(value, date):
                row.append(value.isoformat())
            else:
                row.append(str(value))
        writer.writerow(row)

    # Prepare response
    output.seek(0)

    # Add BOM for Excel compatibility with UTF-8
    csv_content = '\ufeff' + output.getvalue()

    return StreamingResponse(
        iter([csv_content]),
        media_type="text/csv; charset=utf-8",
        headers={
            "Content-Disposition": "attachment; filename=contacts_export.csv"
        }
    )


@router.post("/import/preview", response_model=CSVImportPreview)
async def preview_csv_import(file: UploadFile = File(...)):
    """
    Preview CSV file for import.

    Returns:
    - Detected headers from CSV
    - Auto-suggested column mapping
    - First 5 rows for preview
    - Total row count
    """
    if not file.filename.endswith('.csv'):
        raise HTTPException(status_code=400, detail="File must be a CSV file")

    try:
        # Read file content
        content = await file.read()

        # Try to decode with different encodings
        decoded = None
        for encoding in ['utf-8-sig', 'utf-8', 'latin-1', 'cp1252']:
            try:
                decoded = content.decode(encoding)
                break
            except UnicodeDecodeError:
                continue

        if decoded is None:
            raise HTTPException(status_code=400, detail="Could not decode CSV file")

        # Parse CSV
        reader = csv.DictReader(io.StringIO(decoded))
        headers = reader.fieldnames or []

        if not headers:
            raise HTTPException(status_code=400, detail="CSV file has no headers")

        # Read all rows to get count and preview
        rows = list(reader)
        preview_rows = rows[:5]  # First 5 rows for preview

        # Auto-detect mapping
        suggested_mapping = auto_detect_mapping(headers)

        return CSVImportPreview(
            headers=headers,
            suggested_mapping=suggested_mapping,
            preview_rows=preview_rows,
            total_rows=len(rows)
        )

    except csv.Error as e:
        raise HTTPException(status_code=400, detail=f"CSV parsing error: {str(e)}")
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Error processing file: {str(e)}")


@router.post("/import", response_model=CSVImportResult)
def import_contacts_csv(
    import_request: CSVImportRequest,
    db: Session = Depends(get_db),
):
    """
    Import contacts from CSV data.

    Parameters:
    - column_mapping: Dict mapping CSV column names to CRM field names
    - duplicate_action: How to handle duplicates ('skip', 'update', 'create')
    - data: The CSV data as list of dicts

    Returns import summary with per-row results.
    """
    results = []
    added = 0
    updated = 0
    skipped = 0
    errors = 0

    valid_statuses = {s.value for s in ContactStatus}

    for idx, row in enumerate(import_request.data, start=1):
        try:
            # Map CSV columns to CRM fields
            contact_data = {}
            for csv_col, crm_field in import_request.column_mapping.items():
                if crm_field and csv_col in row:
                    value = row[csv_col]
                    if value and str(value).strip():
                        contact_data[crm_field] = str(value).strip()

            # Validate required email field
            if 'email' not in contact_data or not contact_data['email']:
                results.append(CSVImportRowResult(
                    row_number=idx,
                    status='error',
                    message='Missing required email field'
                ))
                errors += 1
                continue

            email = contact_data['email']

            # Validate email format (basic check)
            if '@' not in email:
                results.append(CSVImportRowResult(
                    row_number=idx,
                    status='error',
                    email=email,
                    message='Invalid email format'
                ))
                errors += 1
                continue

            # Validate status if provided
            if 'status' in contact_data:
                if contact_data['status'] not in valid_statuses:
                    # Try case-insensitive match
                    status_lower = contact_data['status'].lower()
                    matched = False
                    for valid_status in valid_statuses:
                        if valid_status.lower() == status_lower:
                            contact_data['status'] = valid_status
                            matched = True
                            break
                    if not matched:
                        contact_data['status'] = 'Lead'  # Default to Lead

            # Parse date if provided
            if 'last_interaction' in contact_data:
                parsed_date = parse_date(contact_data['last_interaction'])
                contact_data['last_interaction'] = parsed_date

            # Check for existing contact by email
            existing = check_exact_email_match(db, email)

            if existing:
                if import_request.duplicate_action == 'skip':
                    results.append(CSVImportRowResult(
                        row_number=idx,
                        status='skipped',
                        email=email,
                        message='Contact with this email already exists',
                        contact_id=existing.id
                    ))
                    skipped += 1
                elif import_request.duplicate_action == 'update':
                    # Update existing contact
                    for field, value in contact_data.items():
                        if field != 'email':  # Don't update email
                            setattr(existing, field, value)
                    db.commit()
                    db.refresh(existing)
                    results.append(CSVImportRowResult(
                        row_number=idx,
                        status='updated',
                        email=email,
                        message='Contact updated',
                        contact_id=existing.id
                    ))
                    updated += 1
                else:  # 'create' - force create with different email
                    results.append(CSVImportRowResult(
                        row_number=idx,
                        status='skipped',
                        email=email,
                        message='Contact with this email already exists (cannot create duplicate email)'
                    ))
                    skipped += 1
            else:
                # Create new contact
                contact = Contact(**contact_data)
                db.add(contact)
                db.commit()
                db.refresh(contact)
                results.append(CSVImportRowResult(
                    row_number=idx,
                    status='added',
                    email=email,
                    message='Contact created',
                    contact_id=contact.id
                ))
                added += 1

        except Exception as e:
            db.rollback()
            results.append(CSVImportRowResult(
                row_number=idx,
                status='error',
                email=contact_data.get('email'),
                message=str(e)
            ))
            errors += 1

    return CSVImportResult(
        total_rows=len(import_request.data),
        added=added,
        updated=updated,
        skipped=skipped,
        errors=errors,
        results=results
    )


# Bulk operation endpoints
@router.post("/bulk/delete", response_model=BulkDeleteResult)
def bulk_delete_contacts(
    request: BulkDeleteRequest,
    db: Session = Depends(get_db),
):
    """
    Delete multiple contacts by IDs.

    Returns a summary of the operation with per-contact status.
    """
    details = []
    deleted = 0
    not_found = 0
    errors = 0

    for contact_id in request.ids:
        try:
            contact = db.query(Contact).filter(Contact.id == contact_id).first()
            if not contact:
                details.append({
                    "id": contact_id,
                    "status": "not_found",
                    "message": "Contact not found"
                })
                not_found += 1
            else:
                db.delete(contact)
                db.commit()
                details.append({
                    "id": contact_id,
                    "status": "deleted",
                    "message": "Contact deleted"
                })
                deleted += 1
        except Exception as e:
            db.rollback()
            details.append({
                "id": contact_id,
                "status": "error",
                "message": str(e)
            })
            errors += 1

    return BulkDeleteResult(
        total_requested=len(request.ids),
        deleted=deleted,
        not_found=not_found,
        errors=errors,
        details=details
    )


@router.post("/bulk/update", response_model=BulkUpdateResult)
def bulk_update_contacts(
    request: BulkUpdateRequest,
    db: Session = Depends(get_db),
):
    """
    Update multiple contacts with the same values.

    Only provided fields will be updated on all contacts.
    Supports updating: status, owner, last_interaction.
    """
    details = []
    updated = 0
    not_found = 0
    errors = 0

    # Get the fields to update (only non-None values)
    update_fields = {}
    if request.status is not None:
        update_fields['status'] = request.status
    if request.owner is not None:
        update_fields['owner'] = request.owner
    if request.last_interaction is not None:
        update_fields['last_interaction'] = request.last_interaction

    if not update_fields:
        raise HTTPException(
            status_code=400,
            detail="At least one field (status, owner, or last_interaction) must be provided"
        )

    for contact_id in request.ids:
        try:
            contact = db.query(Contact).filter(Contact.id == contact_id).first()
            if not contact:
                details.append({
                    "id": contact_id,
                    "status": "not_found",
                    "message": "Contact not found"
                })
                not_found += 1
            else:
                for field, value in update_fields.items():
                    setattr(contact, field, value)
                db.commit()
                db.refresh(contact)
                details.append({
                    "id": contact_id,
                    "status": "updated",
                    "message": f"Updated: {', '.join(update_fields.keys())}"
                })
                updated += 1
        except Exception as e:
            db.rollback()
            details.append({
                "id": contact_id,
                "status": "error",
                "message": str(e)
            })
            errors += 1

    return BulkUpdateResult(
        total_requested=len(request.ids),
        updated=updated,
        not_found=not_found,
        errors=errors,
        details=details
    )
