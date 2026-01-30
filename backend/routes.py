"""API routes for contacts."""
from typing import Optional, List
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session
from sqlalchemy import or_, func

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
)
from duplicate_detection import check_for_duplicates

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
