"""Duplicate detection service with fuzzy matching."""
from typing import List, Optional, Tuple
from dataclasses import dataclass
from difflib import SequenceMatcher
from urllib.parse import urlparse
import re

from sqlalchemy.orm import Session
from sqlalchemy import func, or_

from models import Contact


@dataclass
class DuplicateMatch:
    """Represents a potential duplicate match with scoring."""
    contact: Contact
    match_type: str  # 'exact_email', 'exact_linkedin', 'fuzzy_name_company'
    similarity_score: float  # 0.0 to 1.0
    reason: str
    should_block: bool  # True for exact matches, False for warnings


def normalize_string(s: Optional[str]) -> str:
    """Normalize a string for comparison: lowercase, remove extra whitespace."""
    if not s:
        return ""
    return " ".join(s.lower().split())


def normalize_linkedin_url(url: Optional[str]) -> Optional[str]:
    """
    Normalize a LinkedIn URL to a comparable format.
    Handles variations like:
    - https://www.linkedin.com/in/johndoe
    - https://linkedin.com/in/johndoe/
    - www.linkedin.com/in/johndoe
    - linkedin.com/in/johndoe
    """
    if not url:
        return None

    url = url.strip().lower()

    # Remove protocol
    url = re.sub(r'^https?://', '', url)

    # Remove www.
    url = re.sub(r'^www\.', '', url)

    # Remove trailing slash
    url = url.rstrip('/')

    # Extract the path after linkedin.com
    if 'linkedin.com/' in url:
        # Get everything after linkedin.com/
        match = re.search(r'linkedin\.com/(.+)', url)
        if match:
            return match.group(1)

    return url


def calculate_string_similarity(s1: str, s2: str) -> float:
    """
    Calculate similarity between two strings using SequenceMatcher.
    Returns a score between 0.0 and 1.0.
    """
    if not s1 or not s2:
        return 0.0

    s1_norm = normalize_string(s1)
    s2_norm = normalize_string(s2)

    if not s1_norm or not s2_norm:
        return 0.0

    return SequenceMatcher(None, s1_norm, s2_norm).ratio()


def check_exact_email_match(
    db: Session,
    email: str,
    exclude_id: Optional[int] = None
) -> Optional[Contact]:
    """Check for exact email match (case-insensitive)."""
    query = db.query(Contact).filter(
        func.lower(Contact.email) == func.lower(email)
    )
    if exclude_id:
        query = query.filter(Contact.id != exclude_id)
    return query.first()


def check_exact_linkedin_match(
    db: Session,
    linkedin: str,
    exclude_id: Optional[int] = None
) -> Optional[Contact]:
    """Check for exact LinkedIn URL match (normalized)."""
    normalized_input = normalize_linkedin_url(linkedin)
    if not normalized_input:
        return None

    # Get all contacts with LinkedIn URLs
    query = db.query(Contact).filter(Contact.linkedin.isnot(None))
    if exclude_id:
        query = query.filter(Contact.id != exclude_id)

    contacts = query.all()

    for contact in contacts:
        if normalize_linkedin_url(contact.linkedin) == normalized_input:
            return contact

    return None


def find_fuzzy_matches(
    db: Session,
    company: Optional[str] = None,
    primary_contact: Optional[str] = None,
    exclude_id: Optional[int] = None,
    similarity_threshold: float = 0.7,
    max_results: int = 5
) -> List[Tuple[Contact, float, str]]:
    """
    Find contacts with similar company + name combinations.
    Returns list of (contact, similarity_score, reason) tuples.
    """
    if not company and not primary_contact:
        return []

    matches: List[Tuple[Contact, float, str]] = []

    query = db.query(Contact)
    if exclude_id:
        query = query.filter(Contact.id != exclude_id)

    # If we have both company and name, filter to likely candidates first
    if company:
        # Get contacts with any company name for comparison
        query = query.filter(Contact.company.isnot(None))

    contacts = query.limit(500).all()  # Limit to prevent performance issues

    for contact in contacts:
        company_sim = 0.0
        name_sim = 0.0
        reasons = []

        if company and contact.company:
            company_sim = calculate_string_similarity(company, contact.company)
            if company_sim >= similarity_threshold:
                reasons.append(f"Company similarity: {company_sim:.0%}")

        if primary_contact and contact.primary_contact:
            name_sim = calculate_string_similarity(primary_contact, contact.primary_contact)
            if name_sim >= similarity_threshold:
                reasons.append(f"Name similarity: {name_sim:.0%}")

        # Calculate combined score
        if company and primary_contact:
            # Both provided: weight equally
            combined_score = (company_sim + name_sim) / 2
        elif company:
            combined_score = company_sim
        else:
            combined_score = name_sim

        # Only include if both company and name are similar (when both provided)
        # or if single field matches threshold
        if company and primary_contact:
            if company_sim >= similarity_threshold and name_sim >= similarity_threshold:
                matches.append((contact, combined_score, " | ".join(reasons)))
        elif combined_score >= similarity_threshold:
            matches.append((contact, combined_score, " | ".join(reasons)))

    # Sort by score descending and limit results
    matches.sort(key=lambda x: x[1], reverse=True)
    return matches[:max_results]


def check_for_duplicates(
    db: Session,
    email: str,
    company: Optional[str] = None,
    primary_contact: Optional[str] = None,
    linkedin: Optional[str] = None,
    exclude_id: Optional[int] = None,
    fuzzy_threshold: float = 0.7
) -> List[DuplicateMatch]:
    """
    Comprehensive duplicate check.

    Returns a list of potential duplicates with match details.
    Matches are ordered by severity: exact matches first, then fuzzy matches by score.

    Args:
        db: Database session
        email: Email to check (required)
        company: Company name for fuzzy matching
        primary_contact: Contact name for fuzzy matching
        linkedin: LinkedIn URL for exact matching
        exclude_id: Contact ID to exclude (for updates)
        fuzzy_threshold: Minimum similarity score for fuzzy matches (0.0-1.0)

    Returns:
        List of DuplicateMatch objects
    """
    duplicates: List[DuplicateMatch] = []

    # 1. Check exact email match (BLOCK)
    email_match = check_exact_email_match(db, email, exclude_id)
    if email_match:
        duplicates.append(DuplicateMatch(
            contact=email_match,
            match_type="exact_email",
            similarity_score=1.0,
            reason=f"Exact email match: {email_match.email}",
            should_block=True
        ))

    # 2. Check exact LinkedIn match (BLOCK)
    if linkedin:
        linkedin_match = check_exact_linkedin_match(db, linkedin, exclude_id)
        if linkedin_match and (not email_match or linkedin_match.id != email_match.id):
            duplicates.append(DuplicateMatch(
                contact=linkedin_match,
                match_type="exact_linkedin",
                similarity_score=1.0,
                reason=f"Same LinkedIn profile: {linkedin_match.linkedin}",
                should_block=True
            ))

    # 3. Check fuzzy company + name matches (WARN)
    if company or primary_contact:
        fuzzy_matches = find_fuzzy_matches(
            db,
            company=company,
            primary_contact=primary_contact,
            exclude_id=exclude_id,
            similarity_threshold=fuzzy_threshold
        )

        # Exclude contacts already found by exact matches
        existing_ids = {d.contact.id for d in duplicates}

        for contact, score, reason in fuzzy_matches:
            if contact.id not in existing_ids:
                duplicates.append(DuplicateMatch(
                    contact=contact,
                    match_type="fuzzy_name_company",
                    similarity_score=score,
                    reason=reason,
                    should_block=False
                ))

    return duplicates
