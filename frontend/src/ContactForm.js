import React, { useState, useEffect, useCallback, useRef } from 'react';
import './ContactForm.css';

const API_URL = process.env.REACT_APP_API_URL || 'http://localhost:8000';

const STATUS_OPTIONS = [
  'Lead',
  'Contacted',
  'Qualified',
  'Proposal',
  'Negotiation',
  'Closed Won',
  'Closed Lost'
];

const EMPTY_CONTACT = {
  status: 'Lead',
  owner: '',
  company: '',
  primary_contact: '',
  role: '',
  email: '',
  linkedin: '',
  other_contacts_1: '',
  other_contacts_2: '',
  last_interaction: '',
  notes: '',
  sales_navigator_person: '',
  sales_navigator_company: ''
};

function ContactForm({ contact, onClose, onSave }) {
  const [formData, setFormData] = useState(EMPTY_CONTACT);
  const [errors, setErrors] = useState({});
  const [duplicates, setDuplicates] = useState([]);
  const [showDuplicateWarning, setShowDuplicateWarning] = useState(false);
  const [isChecking, setIsChecking] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [duplicateCheckType, setDuplicateCheckType] = useState(null);
  const checkTimeoutRef = useRef(null);
  const formRef = useRef(null);
  const isEditing = !!contact?.id;

  useEffect(() => {
    if (contact) {
      setFormData({
        status: contact.status || 'Lead',
        owner: contact.owner || '',
        company: contact.company || '',
        primary_contact: contact.primary_contact || '',
        role: contact.role || '',
        email: contact.email || '',
        linkedin: contact.linkedin || '',
        other_contacts_1: contact.other_contacts_1 || '',
        other_contacts_2: contact.other_contacts_2 || '',
        last_interaction: contact.last_interaction ? contact.last_interaction.split('T')[0] : '',
        notes: contact.notes || '',
        sales_navigator_person: contact.sales_navigator_person || '',
        sales_navigator_company: contact.sales_navigator_company || ''
      });
    } else {
      setFormData(EMPTY_CONTACT);
    }
    setErrors({});
    setDuplicates([]);
    setShowDuplicateWarning(false);
  }, [contact]);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const checkDuplicates = useCallback(async (data, excludeId = null) => {
    const params = new URLSearchParams();
    if (data.email) params.append('email', data.email);
    if (data.company) params.append('company', data.company);
    if (data.primary_contact) params.append('primary_contact', data.primary_contact);
    if (data.linkedin) params.append('linkedin', data.linkedin);
    if (excludeId) params.append('exclude_id', excludeId.toString());

    if (!data.email && !data.company && !data.primary_contact && !data.linkedin) {
      return { is_duplicate: false, potential_matches: [] };
    }

    try {
      const response = await fetch(`${API_URL}/api/contacts/check-duplicate?${params}`);
      if (response.ok) {
        return await response.json();
      }
    } catch (err) {
      console.error('Error checking duplicates:', err);
    }
    return { is_duplicate: false, potential_matches: [] };
  }, []);

  const handleInputChange = useCallback((field, value) => {
    setFormData(prev => ({ ...prev, [field]: value }));
    setErrors(prev => ({ ...prev, [field]: null }));

    if (['email', 'company', 'primary_contact', 'linkedin'].includes(field)) {
      if (checkTimeoutRef.current) {
        clearTimeout(checkTimeoutRef.current);
      }
      checkTimeoutRef.current = setTimeout(async () => {
        const newData = { ...formData, [field]: value };
        setIsChecking(true);
        const result = await checkDuplicates(newData, contact?.id);
        setIsChecking(false);
        if (result.is_duplicate && result.potential_matches.length > 0) {
          setDuplicates(result.potential_matches);
        } else {
          setDuplicates([]);
        }
      }, 500);
    }
  }, [formData, contact, checkDuplicates]);

  const validateForm = () => {
    const newErrors = {};
    if (!formData.email || !formData.email.trim()) {
      newErrors.email = 'Email is required';
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email)) {
      newErrors.email = 'Please enter a valid email address';
    }
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (e, forceCreate = false) => {
    if (e) e.preventDefault();

    if (!validateForm()) return;

    setIsSaving(true);
    try {
      const payload = {
        ...formData,
        last_interaction: formData.last_interaction || null,
        owner: formData.owner || null,
        company: formData.company || null,
        primary_contact: formData.primary_contact || null,
        role: formData.role || null,
        linkedin: formData.linkedin || null,
        other_contacts_1: formData.other_contacts_1 || null,
        other_contacts_2: formData.other_contacts_2 || null,
        notes: formData.notes || null,
        sales_navigator_person: formData.sales_navigator_person || null,
        sales_navigator_company: formData.sales_navigator_company || null,
      };

      if (!isEditing && forceCreate) {
        payload.force_create = true;
      }

      const url = isEditing
        ? `${API_URL}/api/contacts/${contact.id}`
        : `${API_URL}/api/contacts`;

      const response = await fetch(url, {
        method: isEditing ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      if (response.status === 409) {
        const errorData = await response.json();
        const detail = errorData.detail;
        if (detail && typeof detail === 'object') {
          if (detail.duplicate_type === 'blocking') {
            setErrors({ submit: detail.message || 'Cannot create contact: exact duplicate exists' });
            setDuplicates(detail.potential_duplicates || []);
          } else if (detail.duplicate_type === 'warning') {
            setDuplicates(detail.potential_duplicates || []);
            setDuplicateCheckType('warning');
            setShowDuplicateWarning(true);
          }
        } else {
          setErrors({ submit: detail || 'Duplicate contact found' });
        }
        return;
      }

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.detail || 'Failed to save contact');
      }

      const savedContact = await response.json();
      onSave(savedContact);
    } catch (err) {
      setErrors({ submit: err.message });
    } finally {
      setIsSaving(false);
    }
  };

  const handleForceCreate = () => {
    setShowDuplicateWarning(false);
    handleSubmit(null, true);
  };

  const handleFormKeyDown = (e) => {
    if (e.key === 'Enter' && e.target.tagName !== 'TEXTAREA') {
      e.preventDefault();
      handleSubmit(e);
    }
  };

  return (
    <div className="contact-form-overlay" onClick={onClose}>
      <div
        className="contact-form-panel"
        onClick={e => e.stopPropagation()}
        ref={formRef}
      >
        <div className="form-header">
          <h2>{isEditing ? 'Edit Contact' : 'Add New Contact'}</h2>
          <button className="close-btn" onClick={onClose} title="Close (Esc)">×</button>
        </div>

        <form onSubmit={handleSubmit} onKeyDown={handleFormKeyDown}>
          <div className="form-body">
            {errors.submit && (
              <div className="form-error-banner">{errors.submit}</div>
            )}

            {duplicates.length > 0 && !showDuplicateWarning && (
              <div className="duplicate-indicator">
                <span className="indicator-icon">⚠</span>
                <span>
                  {duplicates.length} potential duplicate{duplicates.length > 1 ? 's' : ''} found
                </span>
                {isChecking && <span className="checking-spinner" />}
              </div>
            )}

            <div className="form-section">
              <h3>Basic Information</h3>
              <div className="form-row">
                <div className="form-field">
                  <label htmlFor="email">Email *</label>
                  <input
                    id="email"
                    type="email"
                    value={formData.email}
                    onChange={e => handleInputChange('email', e.target.value)}
                    className={errors.email ? 'error' : ''}
                    placeholder="contact@company.com"
                    autoFocus
                  />
                  {errors.email && <span className="field-error">{errors.email}</span>}
                </div>
                <div className="form-field">
                  <label htmlFor="status">Status</label>
                  <select
                    id="status"
                    value={formData.status}
                    onChange={e => handleInputChange('status', e.target.value)}
                  >
                    {STATUS_OPTIONS.map(status => (
                      <option key={status} value={status}>{status}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="form-row">
                <div className="form-field">
                  <label htmlFor="primary_contact">Primary Contact</label>
                  <input
                    id="primary_contact"
                    type="text"
                    value={formData.primary_contact}
                    onChange={e => handleInputChange('primary_contact', e.target.value)}
                    placeholder="John Doe"
                  />
                </div>
                <div className="form-field">
                  <label htmlFor="role">Role</label>
                  <input
                    id="role"
                    type="text"
                    value={formData.role}
                    onChange={e => handleInputChange('role', e.target.value)}
                    placeholder="CEO, CTO, Manager..."
                  />
                </div>
              </div>

              <div className="form-row">
                <div className="form-field">
                  <label htmlFor="company">Company</label>
                  <input
                    id="company"
                    type="text"
                    value={formData.company}
                    onChange={e => handleInputChange('company', e.target.value)}
                    placeholder="Company Name"
                  />
                </div>
                <div className="form-field">
                  <label htmlFor="owner">Owner</label>
                  <input
                    id="owner"
                    type="text"
                    value={formData.owner}
                    onChange={e => handleInputChange('owner', e.target.value)}
                    placeholder="Sales rep name"
                  />
                </div>
              </div>
            </div>

            <div className="form-section">
              <h3>Contact Links</h3>
              <div className="form-row">
                <div className="form-field full-width">
                  <label htmlFor="linkedin">LinkedIn Profile</label>
                  <input
                    id="linkedin"
                    type="url"
                    value={formData.linkedin}
                    onChange={e => handleInputChange('linkedin', e.target.value)}
                    placeholder="https://linkedin.com/in/username"
                  />
                </div>
              </div>

              <div className="form-row">
                <div className="form-field">
                  <label htmlFor="sales_navigator_person">Sales Navigator (Person)</label>
                  <input
                    id="sales_navigator_person"
                    type="url"
                    value={formData.sales_navigator_person}
                    onChange={e => handleInputChange('sales_navigator_person', e.target.value)}
                    placeholder="Sales Navigator link"
                  />
                </div>
                <div className="form-field">
                  <label htmlFor="sales_navigator_company">Sales Navigator (Company)</label>
                  <input
                    id="sales_navigator_company"
                    type="url"
                    value={formData.sales_navigator_company}
                    onChange={e => handleInputChange('sales_navigator_company', e.target.value)}
                    placeholder="Sales Navigator company link"
                  />
                </div>
              </div>
            </div>

            <div className="form-section">
              <h3>Additional Contacts</h3>
              <div className="form-row">
                <div className="form-field">
                  <label htmlFor="other_contacts_1">Other Contact 1</label>
                  <input
                    id="other_contacts_1"
                    type="text"
                    value={formData.other_contacts_1}
                    onChange={e => handleInputChange('other_contacts_1', e.target.value)}
                    placeholder="Name, email, or phone"
                  />
                </div>
                <div className="form-field">
                  <label htmlFor="other_contacts_2">Other Contact 2</label>
                  <input
                    id="other_contacts_2"
                    type="text"
                    value={formData.other_contacts_2}
                    onChange={e => handleInputChange('other_contacts_2', e.target.value)}
                    placeholder="Name, email, or phone"
                  />
                </div>
              </div>
            </div>

            <div className="form-section">
              <h3>Activity</h3>
              <div className="form-row">
                <div className="form-field">
                  <label htmlFor="last_interaction">Last Interaction</label>
                  <input
                    id="last_interaction"
                    type="date"
                    value={formData.last_interaction}
                    onChange={e => handleInputChange('last_interaction', e.target.value)}
                  />
                </div>
              </div>

              <div className="form-row">
                <div className="form-field full-width">
                  <label htmlFor="notes">Notes</label>
                  <textarea
                    id="notes"
                    value={formData.notes}
                    onChange={e => handleInputChange('notes', e.target.value)}
                    placeholder="Add any relevant notes about this contact..."
                    rows={4}
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="form-footer">
            <button type="button" className="btn-cancel" onClick={onClose}>
              Cancel
            </button>
            <button
              type="submit"
              className="btn-save"
              disabled={isSaving}
            >
              {isSaving ? 'Saving...' : isEditing ? 'Save Changes' : 'Add Contact'}
            </button>
          </div>
        </form>

        {showDuplicateWarning && (
          <div className="duplicate-modal-overlay">
            <div className="duplicate-modal">
              <div className="duplicate-modal-header">
                <h3>Potential Duplicates Found</h3>
              </div>
              <div className="duplicate-modal-body">
                <p>
                  The following contacts appear to be similar to the one you're creating.
                  Please review and decide whether to proceed.
                </p>
                <div className="duplicate-list">
                  {duplicates.map((dup, index) => (
                    <div key={dup.contact?.id || index} className="duplicate-item">
                      <div className="duplicate-info">
                        <strong>{dup.contact?.primary_contact || dup.contact?.email}</strong>
                        {dup.contact?.company && (
                          <span className="duplicate-company"> at {dup.contact.company}</span>
                        )}
                      </div>
                      <div className="duplicate-details">
                        <span className="duplicate-email">{dup.contact?.email}</span>
                        <span className={`match-badge ${dup.should_block ? 'blocking' : 'warning'}`}>
                          {dup.match_type === 'exact_email' && 'Exact email match'}
                          {dup.match_type === 'exact_linkedin' && 'Exact LinkedIn match'}
                          {dup.match_type === 'fuzzy_name_company' && (
                            `${Math.round((dup.similarity_score || 0) * 100)}% similar`
                          )}
                        </span>
                      </div>
                      <div className="duplicate-reason">{dup.reason}</div>
                    </div>
                  ))}
                </div>
              </div>
              <div className="duplicate-modal-footer">
                <button
                  className="btn-cancel"
                  onClick={() => setShowDuplicateWarning(false)}
                >
                  Go Back
                </button>
                {duplicateCheckType === 'warning' && (
                  <button
                    className="btn-force"
                    onClick={handleForceCreate}
                  >
                    Add Anyway
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default ContactForm;
