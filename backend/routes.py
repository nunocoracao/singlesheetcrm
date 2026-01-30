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
    ContactStatus,
)

router = APIRouter(prefix="/api/contacts", tags=["contacts"])


@router.get("", response_model=ContactListResponse)
def list_contacts(
    page: int = Query(1, ge=1, description="Page number"),
    page_size: int = Query(50, ge=1, le=100, description="Items per page"),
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
    exclude_id: Optional[int] = Query(None, description="Contact ID to exclude from check"),
    db: Session = Depends(get_db),
):
    """
    Check if a contact might be a duplicate.

    Returns potential matches based on:
    - Exact email match (highest confidence)
    - Same company + similar name (medium confidence)
    - Same company (lower confidence)

    Use exclude_id when editing an existing contact to exclude itself from results.
    """
    if not email and not company and not primary_contact:
        raise HTTPException(
            status_code=400,
            detail="At least one of email, company, or primary_contact must be provided"
        )

    potential_matches: List[Contact] = []
    match_reason = None

    query = db.query(Contact)
    if exclude_id:
        query = query.filter(Contact.id != exclude_id)

    # Check for exact email match (highest priority)
    if email:
        email_match = query.filter(
            func.lower(Contact.email) == func.lower(email)
        ).first()
        if email_match:
            return DuplicateCheckResponse(
                is_duplicate=True,
                potential_matches=[email_match],
                match_reason="Exact email match found"
            )

    # Check for company + name match
    if company and primary_contact:
        company_name_matches = query.filter(
            Contact.company.ilike(f"%{company}%"),
            Contact.primary_contact.ilike(f"%{primary_contact}%")
        ).limit(5).all()
        if company_name_matches:
            potential_matches.extend(company_name_matches)
            match_reason = "Same company and similar contact name"

    # Check for company-only match if we haven't found anything yet
    if not potential_matches and company:
        company_matches = query.filter(
            Contact.company.ilike(f"%{company}%")
        ).limit(5).all()
        if company_matches:
            potential_matches.extend(company_matches)
            match_reason = "Same company"

    return DuplicateCheckResponse(
        is_duplicate=len(potential_matches) > 0,
        potential_matches=potential_matches,
        match_reason=match_reason if potential_matches else None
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
    Create a new contact.

    Email must be unique. Returns 409 if email already exists.
    """
    # Check for existing email
    existing = db.query(Contact).filter(
        func.lower(Contact.email) == func.lower(contact_data.email)
    ).first()
    if existing:
        raise HTTPException(
            status_code=409,
            detail=f"Contact with email '{contact_data.email}' already exists"
        )

    contact = Contact(**contact_data.model_dump())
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
    Returns 409 if email change would create a duplicate.
    """
    contact = db.query(Contact).filter(Contact.id == contact_id).first()
    if not contact:
        raise HTTPException(status_code=404, detail="Contact not found")

    update_data = contact_data.model_dump(exclude_unset=True)

    # Check for email uniqueness if email is being changed
    if "email" in update_data and update_data["email"]:
        if update_data["email"].lower() != contact.email.lower():
            existing = db.query(Contact).filter(
                func.lower(Contact.email) == func.lower(update_data["email"]),
                Contact.id != contact_id
            ).first()
            if existing:
                raise HTTPException(
                    status_code=409,
                    detail=f"Contact with email '{update_data['email']}' already exists"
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
