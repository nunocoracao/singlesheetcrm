"""SQLAlchemy ORM models."""
from sqlalchemy import Column, Integer, String, Text, Date, DateTime, Enum
from sqlalchemy.sql import func
import enum

from database import Base


class ContactStatus(str, enum.Enum):
    """Contact status enum matching PostgreSQL enum."""
    LEAD = "Lead"
    CONTACTED = "Contacted"
    QUALIFIED = "Qualified"
    PROPOSAL = "Proposal"
    NEGOTIATION = "Negotiation"
    CLOSED_WON = "Closed Won"
    CLOSED_LOST = "Closed Lost"


class Contact(Base):
    """Contact model representing CRM contacts."""
    __tablename__ = "contacts"

    id = Column(Integer, primary_key=True, index=True)
    status = Column(
        Enum(ContactStatus, name="contact_status", create_type=False, values_callable=lambda obj: [e.value for e in obj]),
        default=ContactStatus.LEAD
    )
    owner = Column(String(100))
    company = Column(String(200))
    primary_contact = Column(String(200))
    role = Column(String(100))
    email = Column(String(200), unique=True, nullable=False, index=True)
    linkedin = Column(String(500))
    other_contacts_1 = Column(Text)
    other_contacts_2 = Column(Text)
    last_interaction = Column(Date)
    notes = Column(Text)
    sales_navigator_person = Column(String(500))
    sales_navigator_company = Column(String(500))
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())
