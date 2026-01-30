"""Pydantic schemas for request/response validation."""
from datetime import date, datetime
from typing import Optional, List
from pydantic import BaseModel, EmailStr, Field
from enum import Enum


class ContactStatus(str, Enum):
    """Contact status enum for API."""
    LEAD = "Lead"
    CONTACTED = "Contacted"
    QUALIFIED = "Qualified"
    PROPOSAL = "Proposal"
    NEGOTIATION = "Negotiation"
    CLOSED_WON = "Closed Won"
    CLOSED_LOST = "Closed Lost"


class ContactBase(BaseModel):
    """Base schema for contact data."""
    status: Optional[ContactStatus] = ContactStatus.LEAD
    owner: Optional[str] = Field(None, max_length=100)
    company: Optional[str] = Field(None, max_length=200)
    primary_contact: Optional[str] = Field(None, max_length=200)
    role: Optional[str] = Field(None, max_length=100)
    email: EmailStr
    linkedin: Optional[str] = Field(None, max_length=500)
    other_contacts_1: Optional[str] = None
    other_contacts_2: Optional[str] = None
    last_interaction: Optional[date] = None
    notes: Optional[str] = None
    sales_navigator_person: Optional[str] = Field(None, max_length=500)
    sales_navigator_company: Optional[str] = Field(None, max_length=500)


class ContactCreate(ContactBase):
    """Schema for creating a contact."""
    force_create: bool = Field(
        default=False,
        description="Set to true to create despite fuzzy match warnings (will not bypass exact email/LinkedIn blocks)"
    )


class ContactUpdate(BaseModel):
    """Schema for updating a contact (all fields optional)."""
    status: Optional[ContactStatus] = None
    owner: Optional[str] = Field(None, max_length=100)
    company: Optional[str] = Field(None, max_length=200)
    primary_contact: Optional[str] = Field(None, max_length=200)
    role: Optional[str] = Field(None, max_length=100)
    email: Optional[EmailStr] = None
    linkedin: Optional[str] = Field(None, max_length=500)
    other_contacts_1: Optional[str] = None
    other_contacts_2: Optional[str] = None
    last_interaction: Optional[date] = None
    notes: Optional[str] = None
    sales_navigator_person: Optional[str] = Field(None, max_length=500)
    sales_navigator_company: Optional[str] = Field(None, max_length=500)


class ContactResponse(ContactBase):
    """Schema for contact response."""
    id: int
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True


class ContactListResponse(BaseModel):
    """Schema for paginated contact list response."""
    contacts: List[ContactResponse]
    total: int
    page: int
    page_size: int


class PotentialDuplicate(BaseModel):
    """Schema for a potential duplicate contact with match details."""
    contact: ContactResponse
    match_type: str  # 'exact_email', 'exact_linkedin', 'fuzzy_name_company'
    similarity_score: float  # 0.0 to 1.0
    reason: str
    should_block: bool  # True for exact matches (block), False for fuzzy (warn)


class DuplicateCheckResponse(BaseModel):
    """Schema for duplicate check response."""
    is_duplicate: bool
    has_blocking_match: bool  # True if any exact match found (should prevent creation)
    potential_matches: List[PotentialDuplicate]
    match_reason: Optional[str] = None


class ErrorResponse(BaseModel):
    """Schema for error responses."""
    detail: str


class DuplicateErrorResponse(BaseModel):
    """Schema for error response when duplicates are detected."""
    detail: str
    duplicate_type: str  # 'blocking' or 'warning'
    potential_duplicates: List[PotentialDuplicate]


# CSV Import/Export schemas
class CSVColumnMapping(BaseModel):
    """Schema for mapping CSV column to CRM field."""
    csv_column: str
    crm_field: Optional[str] = None  # None means skip this column


class CSVImportPreview(BaseModel):
    """Schema for CSV import preview response."""
    headers: List[str]
    suggested_mapping: dict  # csv_column -> crm_field
    preview_rows: List[dict]  # First few rows as dicts
    total_rows: int


class CSVImportRequest(BaseModel):
    """Schema for CSV import request with mappings."""
    column_mapping: dict  # csv_column -> crm_field
    duplicate_action: str = Field(
        default="skip",
        description="How to handle duplicates: 'skip', 'update', or 'create'"
    )
    data: List[dict]  # The CSV data as list of dicts (using CSV column names)


class CSVImportRowResult(BaseModel):
    """Schema for single row import result."""
    row_number: int
    status: str  # 'added', 'updated', 'skipped', 'error'
    email: Optional[str] = None
    message: Optional[str] = None
    contact_id: Optional[int] = None


class CSVImportResult(BaseModel):
    """Schema for CSV import summary."""
    total_rows: int
    added: int
    updated: int
    skipped: int
    errors: int
    results: List[CSVImportRowResult]


# Bulk operation schemas
class BulkDeleteRequest(BaseModel):
    """Schema for bulk delete request."""
    ids: List[int] = Field(..., min_length=1, description="List of contact IDs to delete")


class BulkDeleteResult(BaseModel):
    """Schema for bulk delete result."""
    total_requested: int
    deleted: int
    not_found: int
    errors: int
    details: List[dict]


class BulkUpdateRequest(BaseModel):
    """Schema for bulk update request."""
    ids: List[int] = Field(..., min_length=1, description="List of contact IDs to update")
    status: Optional[ContactStatus] = None
    owner: Optional[str] = Field(None, max_length=100)
    last_interaction: Optional[date] = None


class BulkUpdateResult(BaseModel):
    """Schema for bulk update result."""
    total_requested: int
    updated: int
    not_found: int
    errors: int
    details: List[dict]
