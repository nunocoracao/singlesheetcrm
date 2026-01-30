import React, { useState, useEffect, useCallback, useRef } from 'react';
import './CRMSpreadsheet.css';
import ContactForm from './ContactForm';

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

const COLUMNS = [
  { key: 'status', label: 'Status', width: 120, editable: true, type: 'status' },
  { key: 'owner', label: 'Owner', width: 100, editable: true },
  { key: 'company', label: 'Company', width: 150, editable: true },
  { key: 'primary_contact', label: 'Primary Contact', width: 150, editable: true },
  { key: 'role', label: 'Role', width: 120, editable: true },
  { key: 'email', label: 'Email', width: 200, editable: true, type: 'email' },
  { key: 'linkedin', label: 'LinkedIn', width: 150, editable: true, type: 'link' },
  { key: 'other_contacts_1', label: 'Other Contacts', width: 150, editable: true },
  { key: 'other_contacts_2', label: 'Other Contacts', width: 150, editable: true },
  { key: 'last_interaction', label: 'Last Interaction', width: 120, editable: true, type: 'date' },
  { key: 'notes', label: 'Notes', width: 200, editable: true },
  { key: 'sales_navigator_person', label: 'Sales Navigator Person', width: 150, editable: true, type: 'link' },
  { key: 'sales_navigator_company', label: 'Sales Navigator Company', width: 150, editable: true, type: 'link' }
];

function CRMSpreadsheet() {
  const [contacts, setContacts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [sortBy, setSortBy] = useState('updated_at');
  const [sortOrder, setSortOrder] = useState('desc');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [pageSize] = useState(50);
  const [search, setSearch] = useState('');
  const [editingCell, setEditingCell] = useState(null);
  const [editValue, setEditValue] = useState('');
  const [columnWidths, setColumnWidths] = useState(() => {
    const widths = {};
    COLUMNS.forEach(col => {
      widths[col.key] = col.width;
    });
    return widths;
  });
  const resizingRef = useRef(null);
  const inputRef = useRef(null);
  const [showForm, setShowForm] = useState(false);
  const [editingContact, setEditingContact] = useState(null);

  const fetchContacts = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        page: page.toString(),
        page_size: pageSize.toString(),
        sort_by: sortBy,
        sort_order: sortOrder
      });
      if (search) {
        params.append('search', search);
      }

      const response = await fetch(`${API_URL}/api/contacts?${params}`);
      if (!response.ok) {
        throw new Error('Failed to fetch contacts');
      }
      const data = await response.json();
      setContacts(data.contacts);
      setTotal(data.total);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [page, pageSize, sortBy, sortOrder, search]);

  useEffect(() => {
    fetchContacts();
  }, [fetchContacts]);

  useEffect(() => {
    if (editingCell && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [editingCell]);

  const handleSort = (columnKey) => {
    if (sortBy === columnKey) {
      setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc');
    } else {
      setSortBy(columnKey);
      setSortOrder('asc');
    }
  };

  const handleCellClick = (contactId, columnKey, value) => {
    const column = COLUMNS.find(c => c.key === columnKey);
    if (column?.editable) {
      setEditingCell({ contactId, columnKey });
      setEditValue(value || '');
    }
  };

  const handleCellChange = (e) => {
    setEditValue(e.target.value);
  };

  const handleStatusChange = async (contactId, newStatus) => {
    try {
      const response = await fetch(`${API_URL}/api/contacts/${contactId}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ status: newStatus })
      });

      if (!response.ok) {
        throw new Error('Failed to update contact');
      }

      const updatedContact = await response.json();
      setContacts(contacts.map(c =>
        c.id === contactId ? updatedContact : c
      ));
    } catch (err) {
      console.error('Error updating status:', err);
      alert('Failed to update status');
    }
  };

  const handleCellBlur = async () => {
    if (!editingCell) return;

    const { contactId, columnKey } = editingCell;
    const contact = contacts.find(c => c.id === contactId);
    const originalValue = contact[columnKey];

    if (editValue !== (originalValue || '')) {
      try {
        const response = await fetch(`${API_URL}/api/contacts/${contactId}`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({ [columnKey]: editValue || null })
        });

        if (!response.ok) {
          const errorData = await response.json();
          throw new Error(errorData.detail || 'Failed to update contact');
        }

        const updatedContact = await response.json();
        setContacts(contacts.map(c =>
          c.id === contactId ? updatedContact : c
        ));
      } catch (err) {
        console.error('Error updating contact:', err);
        alert(`Failed to update: ${err.message}`);
      }
    }

    setEditingCell(null);
    setEditValue('');
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter') {
      handleCellBlur();
    } else if (e.key === 'Escape') {
      setEditingCell(null);
      setEditValue('');
    }
  };

  const handleResizeStart = (e, columnKey) => {
    e.preventDefault();
    e.stopPropagation();
    resizingRef.current = {
      columnKey,
      startX: e.clientX,
      startWidth: columnWidths[columnKey]
    };

    const handleMouseMove = (e) => {
      if (resizingRef.current) {
        const diff = e.clientX - resizingRef.current.startX;
        const newWidth = Math.max(50, resizingRef.current.startWidth + diff);
        setColumnWidths(prev => ({
          ...prev,
          [resizingRef.current.columnKey]: newWidth
        }));
      }
    };

    const handleMouseUp = () => {
      resizingRef.current = null;
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
    };

    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', handleMouseUp);
  };

  const handleSearchChange = (e) => {
    setSearch(e.target.value);
    setPage(1);
  };

  const handleAddContact = () => {
    setEditingContact(null);
    setShowForm(true);
  };

  const handleEditContact = (contact) => {
    setEditingContact(contact);
    setShowForm(true);
  };

  const handleCloseForm = () => {
    setShowForm(false);
    setEditingContact(null);
  };

  const handleSaveContact = (savedContact) => {
    if (editingContact) {
      setContacts(contacts.map(c =>
        c.id === savedContact.id ? savedContact : c
      ));
    } else {
      fetchContacts();
    }
    setShowForm(false);
    setEditingContact(null);
  };

  const renderCell = (contact, column) => {
    const value = contact[column.key];
    const isEditing = editingCell?.contactId === contact.id && editingCell?.columnKey === column.key;

    if (column.type === 'status') {
      return (
        <select
          className="status-select"
          value={value || 'Lead'}
          onChange={(e) => handleStatusChange(contact.id, e.target.value)}
          onClick={(e) => e.stopPropagation()}
        >
          {STATUS_OPTIONS.map(status => (
            <option key={status} value={status}>{status}</option>
          ))}
        </select>
      );
    }

    if (isEditing) {
      return (
        <input
          ref={inputRef}
          type={column.type === 'date' ? 'date' : 'text'}
          className="cell-input"
          value={editValue}
          onChange={handleCellChange}
          onBlur={handleCellBlur}
          onKeyDown={handleKeyDown}
        />
      );
    }

    if (column.type === 'link' && value) {
      const url = value.startsWith('http') ? value : `https://${value}`;
      const displayText = column.key === 'linkedin'
        ? (value.includes('linkedin.com') ? 'LinkedIn Profile' : value)
        : value;
      return (
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className="linkedin-link"
          onClick={(e) => e.stopPropagation()}
        >
          {displayText}
        </a>
      );
    }

    if (column.type === 'date' && value) {
      return new Date(value).toLocaleDateString();
    }

    return value || '';
  };

  const getStatusClass = (status) => {
    if (!status) return '';
    return `status-${status.replace(/\s+/g, '-')}`;
  };

  const totalPages = Math.ceil(total / pageSize);

  if (loading && contacts.length === 0) {
    return (
      <div className="crm-container">
        <div className="loading">Loading contacts...</div>
      </div>
    );
  }

  if (error && contacts.length === 0) {
    return (
      <div className="crm-container">
        <div className="error">
          <span>Error: {error}</span>
          <button className="retry-btn" onClick={fetchContacts}>Retry</button>
        </div>
      </div>
    );
  }

  return (
    <div className="crm-container">
      <div className="crm-header">
        <h1>SingleSheet CRM</h1>
        <div className="crm-toolbar">
          <input
            type="text"
            className="crm-search"
            placeholder="Search contacts..."
            value={search}
            onChange={handleSearchChange}
          />
          <button className="add-contact-btn" onClick={handleAddContact}>
            + Add Contact
          </button>
        </div>
      </div>

      <div className="spreadsheet-container">
        <table className="spreadsheet-table">
          <thead>
            <tr>
              <th style={{ width: 60 }} className="actions-header">
                <div className="th-content">
                  <span>Edit</span>
                </div>
              </th>
              {COLUMNS.map(column => (
                <th
                  key={column.key}
                  style={{ width: columnWidths[column.key] }}
                  onClick={() => handleSort(column.key)}
                >
                  <div className="th-content">
                    <span>{column.label}</span>
                    {sortBy === column.key && (
                      <span className="sort-indicator">
                        {sortOrder === 'asc' ? '▲' : '▼'}
                      </span>
                    )}
                  </div>
                  <div
                    className="resize-handle"
                    onMouseDown={(e) => handleResizeStart(e, column.key)}
                  />
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {contacts.length === 0 ? (
              <tr>
                <td colSpan={COLUMNS.length + 1}>
                  <div className="empty-state">
                    <span>No contacts found</span>
                    <span>Add your first contact to get started</span>
                  </div>
                </td>
              </tr>
            ) : (
              contacts.map(contact => (
                <tr key={contact.id}>
                  <td className="actions-cell">
                    <button
                      className="edit-btn"
                      onClick={() => handleEditContact(contact)}
                      title="Edit contact"
                    >
                      ✎
                    </button>
                  </td>
                  {COLUMNS.map(column => (
                    <td
                      key={column.key}
                      style={{ width: columnWidths[column.key] }}
                      className={column.key === 'status' ? getStatusClass(contact.status) : ''}
                      onClick={() => handleCellClick(contact.id, column.key, contact[column.key])}
                    >
                      {renderCell(contact, column)}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {total > 0 && (
        <div className="pagination">
          <div className="pagination-info">
            Showing {((page - 1) * pageSize) + 1} - {Math.min(page * pageSize, total)} of {total} contacts
          </div>
          <div className="pagination-controls">
            <button
              className="page-btn"
              disabled={page === 1}
              onClick={() => setPage(p => p - 1)}
            >
              Previous
            </button>
            <span>Page {page} of {totalPages}</span>
            <button
              className="page-btn"
              disabled={page >= totalPages}
              onClick={() => setPage(p => p + 1)}
            >
              Next
            </button>
          </div>
        </div>
      )}

      {showForm && (
        <ContactForm
          contact={editingContact}
          onClose={handleCloseForm}
          onSave={handleSaveContact}
        />
      )}
    </div>
  );
}

export default CRMSpreadsheet;
