import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import './CRMSpreadsheet.css';
import ContactForm from './ContactForm';
import CSVImportModal from './CSVImportModal';
import BulkActionToolbar from './BulkActionToolbar';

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

// Helper to parse URL params into filter state
const parseURLParams = () => {
  const params = new URLSearchParams(window.location.search);
  return {
    search: params.get('search') || '',
    statusFilters: params.get('status') ? params.get('status').split(',') : [],
    ownerFilter: params.get('owner') || '',
    dateFrom: params.get('dateFrom') || '',
    dateTo: params.get('dateTo') || '',
    sortBy: params.get('sortBy') || 'updated_at',
    sortOrder: params.get('sortOrder') || 'desc',
    page: parseInt(params.get('page')) || 1
  };
};

// Helper to update URL with current filters
const updateURLParams = (filters) => {
  const params = new URLSearchParams();
  if (filters.search) params.set('search', filters.search);
  if (filters.statusFilters.length > 0) params.set('status', filters.statusFilters.join(','));
  if (filters.ownerFilter) params.set('owner', filters.ownerFilter);
  if (filters.dateFrom) params.set('dateFrom', filters.dateFrom);
  if (filters.dateTo) params.set('dateTo', filters.dateTo);
  if (filters.sortBy !== 'updated_at') params.set('sortBy', filters.sortBy);
  if (filters.sortOrder !== 'desc') params.set('sortOrder', filters.sortOrder);
  if (filters.page > 1) params.set('page', filters.page.toString());

  const newURL = params.toString()
    ? `${window.location.pathname}?${params.toString()}`
    : window.location.pathname;
  window.history.replaceState({}, '', newURL);
};

function CRMSpreadsheet() {
  // Initialize state from URL params
  const initialParams = parseURLParams();

  const [contacts, setContacts] = useState([]);
  const [allContacts, setAllContacts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [sortBy, setSortBy] = useState(initialParams.sortBy);
  const [sortOrder, setSortOrder] = useState(initialParams.sortOrder);
  const [page, setPage] = useState(initialParams.page);
  const [total, setTotal] = useState(0);
  const [pageSize] = useState(50);
  const [search, setSearch] = useState(initialParams.search);
  const [statusFilters, setStatusFilters] = useState(initialParams.statusFilters);
  const [ownerFilter, setOwnerFilter] = useState(initialParams.ownerFilter);
  const [dateFrom, setDateFrom] = useState(initialParams.dateFrom);
  const [dateTo, setDateTo] = useState(initialParams.dateTo);
  const [showStatusDropdown, setShowStatusDropdown] = useState(false);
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
  const statusDropdownRef = useRef(null);
  const [showForm, setShowForm] = useState(false);
  const [editingContact, setEditingContact] = useState(null);
  const [showImportModal, setShowImportModal] = useState(false);

  // Selection state for bulk operations
  const [selectedContacts, setSelectedContacts] = useState(new Set());
  const [lastSelectedIndex, setLastSelectedIndex] = useState(null);

  // Extract unique owners from contacts for filter dropdown
  const uniqueOwners = useMemo(() => {
    const owners = new Set();
    allContacts.forEach(c => {
      if (c.owner) owners.add(c.owner);
    });
    return Array.from(owners).sort();
  }, [allContacts]);

  // Check if any filters are active
  const hasActiveFilters = useMemo(() => {
    return search || statusFilters.length > 0 || ownerFilter || dateFrom || dateTo;
  }, [search, statusFilters, ownerFilter, dateFrom, dateTo]);

  // Update URL whenever filters change
  useEffect(() => {
    updateURLParams({
      search,
      statusFilters,
      ownerFilter,
      dateFrom,
      dateTo,
      sortBy,
      sortOrder,
      page
    });
  }, [search, statusFilters, ownerFilter, dateFrom, dateTo, sortBy, sortOrder, page]);

  // Close status dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (statusDropdownRef.current && !statusDropdownRef.current.contains(event.target)) {
        setShowStatusDropdown(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const fetchContacts = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      // Fetch all contacts for client-side filtering
      const params = new URLSearchParams({
        page: '1',
        page_size: '10000',
        sort_by: sortBy,
        sort_order: sortOrder
      });

      const response = await fetch(`${API_URL}/api/contacts?${params}`);
      if (!response.ok) {
        throw new Error('Failed to fetch contacts');
      }
      const data = await response.json();
      setAllContacts(data.contacts);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [sortBy, sortOrder]);

  // Apply filters client-side for real-time filtering
  const filteredContacts = useMemo(() => {
    let result = [...allContacts];

    // Global search filter
    if (search) {
      const searchLower = search.toLowerCase();
      result = result.filter(contact => {
        return COLUMNS.some(col => {
          const value = contact[col.key];
          if (value) {
            return value.toString().toLowerCase().includes(searchLower);
          }
          return false;
        });
      });
    }

    // Status filter (multi-select)
    if (statusFilters.length > 0) {
      result = result.filter(contact => statusFilters.includes(contact.status));
    }

    // Owner filter
    if (ownerFilter) {
      result = result.filter(contact => contact.owner === ownerFilter);
    }

    // Date range filter for Last Interaction
    if (dateFrom) {
      result = result.filter(contact => {
        if (!contact.last_interaction) return false;
        return contact.last_interaction >= dateFrom;
      });
    }
    if (dateTo) {
      result = result.filter(contact => {
        if (!contact.last_interaction) return false;
        return contact.last_interaction <= dateTo;
      });
    }

    return result;
  }, [allContacts, search, statusFilters, ownerFilter, dateFrom, dateTo]);

  // Paginate filtered results
  const paginatedContacts = useMemo(() => {
    const start = (page - 1) * pageSize;
    const end = start + pageSize;
    return filteredContacts.slice(start, end);
  }, [filteredContacts, page, pageSize]);

  // Update total and contacts whenever filtered results change
  useEffect(() => {
    setTotal(filteredContacts.length);
    setContacts(paginatedContacts);
  }, [filteredContacts, paginatedContacts]);

  // Reset page when filters change
  useEffect(() => {
    setPage(1);
  }, [search, statusFilters, ownerFilter, dateFrom, dateTo]);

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
  };

  const handleStatusFilterChange = (status) => {
    setStatusFilters(prev => {
      if (prev.includes(status)) {
        return prev.filter(s => s !== status);
      } else {
        return [...prev, status];
      }
    });
  };

  const handleOwnerFilterChange = (e) => {
    setOwnerFilter(e.target.value);
  };

  const handleDateFromChange = (e) => {
    setDateFrom(e.target.value);
  };

  const handleDateToChange = (e) => {
    setDateTo(e.target.value);
  };

  const clearAllFilters = () => {
    setSearch('');
    setStatusFilters([]);
    setOwnerFilter('');
    setDateFrom('');
    setDateTo('');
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

  const handleExportAll = () => {
    // Export all contacts
    window.location.href = `${API_URL}/api/contacts/export/csv`;
  };

  const handleExportFiltered = () => {
    // Export with current filters
    const params = new URLSearchParams();
    if (statusFilters.length === 1) {
      params.set('status', statusFilters[0]);
    }
    if (ownerFilter) {
      params.set('owner', ownerFilter);
    }
    if (search) {
      params.set('search', search);
    }
    const queryString = params.toString();
    window.location.href = `${API_URL}/api/contacts/export/csv${queryString ? '?' + queryString : ''}`;
  };

  const handleImportComplete = () => {
    fetchContacts();
  };

  // Selection handlers for bulk operations
  const handleSelectContact = (contactId, index, event) => {
    const newSelected = new Set(selectedContacts);

    if (event.shiftKey && lastSelectedIndex !== null) {
      // Shift+click: select range
      const start = Math.min(lastSelectedIndex, index);
      const end = Math.max(lastSelectedIndex, index);
      const currentPageContacts = contacts;

      for (let i = start; i <= end; i++) {
        if (currentPageContacts[i]) {
          newSelected.add(currentPageContacts[i].id);
        }
      }
    } else {
      // Normal click: toggle selection
      if (newSelected.has(contactId)) {
        newSelected.delete(contactId);
      } else {
        newSelected.add(contactId);
      }
      setLastSelectedIndex(index);
    }

    setSelectedContacts(newSelected);
  };

  const handleSelectAll = () => {
    if (selectedContacts.size === filteredContacts.length) {
      // Deselect all
      setSelectedContacts(new Set());
    } else {
      // Select all filtered contacts
      const allIds = new Set(filteredContacts.map(c => c.id));
      setSelectedContacts(allIds);
    }
    setLastSelectedIndex(null);
  };

  const handleClearSelection = () => {
    setSelectedContacts(new Set());
    setLastSelectedIndex(null);
  };

  // Bulk operation handlers
  const handleBulkDelete = async () => {
    const ids = Array.from(selectedContacts);
    try {
      const response = await fetch(`${API_URL}/api/contacts/bulk/delete`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids })
      });

      if (!response.ok) {
        throw new Error('Failed to delete contacts');
      }

      const result = await response.json();
      handleClearSelection();
      fetchContacts();
      return result;
    } catch (err) {
      console.error('Error deleting contacts:', err);
      throw err;
    }
  };

  const handleBulkUpdateStatus = async (status) => {
    const ids = Array.from(selectedContacts);
    try {
      const response = await fetch(`${API_URL}/api/contacts/bulk/update`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids, status })
      });

      if (!response.ok) {
        throw new Error('Failed to update contacts');
      }

      const result = await response.json();
      handleClearSelection();
      fetchContacts();
      return result;
    } catch (err) {
      console.error('Error updating contacts:', err);
      throw err;
    }
  };

  const handleBulkUpdateOwner = async (owner) => {
    const ids = Array.from(selectedContacts);
    try {
      const response = await fetch(`${API_URL}/api/contacts/bulk/update`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids, owner })
      });

      if (!response.ok) {
        throw new Error('Failed to update contacts');
      }

      const result = await response.json();
      handleClearSelection();
      fetchContacts();
      return result;
    } catch (err) {
      console.error('Error updating contacts:', err);
      throw err;
    }
  };

  const handleBulkUpdateDate = async (date) => {
    const ids = Array.from(selectedContacts);
    try {
      const response = await fetch(`${API_URL}/api/contacts/bulk/update`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids, last_interaction: date })
      });

      if (!response.ok) {
        throw new Error('Failed to update contacts');
      }

      const result = await response.json();
      handleClearSelection();
      fetchContacts();
      return result;
    } catch (err) {
      console.error('Error updating contacts:', err);
      throw err;
    }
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
            placeholder="Search all fields..."
            value={search}
            onChange={handleSearchChange}
          />
          <button className="import-btn" onClick={() => setShowImportModal(true)}>
            Import CSV
          </button>
          <div className="export-dropdown">
            <button className="export-btn">
              Export CSV
              <span className="dropdown-arrow">▼</span>
            </button>
            <div className="export-menu">
              <button onClick={handleExportAll}>Export All Contacts</button>
              {hasActiveFilters && (
                <button onClick={handleExportFiltered}>Export Filtered ({total})</button>
              )}
            </div>
          </div>
          <button className="add-contact-btn" onClick={handleAddContact}>
            + Add Contact
          </button>
        </div>
      </div>

      <div className="filter-bar">
        <div className="filter-group">
          <label>Status:</label>
          <div className="status-filter-dropdown" ref={statusDropdownRef}>
            <button
              className={`filter-dropdown-btn ${statusFilters.length > 0 ? 'active' : ''}`}
              onClick={() => setShowStatusDropdown(!showStatusDropdown)}
            >
              {statusFilters.length === 0
                ? 'All Statuses'
                : statusFilters.length === 1
                  ? statusFilters[0]
                  : `${statusFilters.length} selected`}
              <span className="dropdown-arrow">{showStatusDropdown ? '▲' : '▼'}</span>
            </button>
            {showStatusDropdown && (
              <div className="status-dropdown-menu">
                {STATUS_OPTIONS.map(status => (
                  <label key={status} className="status-option">
                    <input
                      type="checkbox"
                      checked={statusFilters.includes(status)}
                      onChange={() => handleStatusFilterChange(status)}
                    />
                    <span className={`status-label ${status.replace(/\s+/g, '-')}`}>{status}</span>
                  </label>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="filter-group">
          <label>Owner:</label>
          <select
            className="owner-filter-select"
            value={ownerFilter}
            onChange={handleOwnerFilterChange}
          >
            <option value="">All Owners</option>
            {uniqueOwners.map(owner => (
              <option key={owner} value={owner}>{owner}</option>
            ))}
          </select>
        </div>

        <div className="filter-group">
          <label>Last Interaction:</label>
          <div className="date-range-filter">
            <input
              type="date"
              className="date-filter-input"
              value={dateFrom}
              onChange={handleDateFromChange}
              placeholder="From"
            />
            <span className="date-separator">to</span>
            <input
              type="date"
              className="date-filter-input"
              value={dateTo}
              onChange={handleDateToChange}
              placeholder="To"
            />
          </div>
        </div>

        {hasActiveFilters && (
          <button className="clear-filters-btn" onClick={clearAllFilters}>
            Clear All Filters
          </button>
        )}

        <div className="filter-results-count">
          {total} {total === 1 ? 'contact' : 'contacts'} {hasActiveFilters && 'found'}
        </div>
      </div>

      {selectedContacts.size > 0 && (
        <BulkActionToolbar
          selectedCount={selectedContacts.size}
          totalCount={filteredContacts.length}
          onClearSelection={handleClearSelection}
          onBulkDelete={handleBulkDelete}
          onBulkUpdateStatus={handleBulkUpdateStatus}
          onBulkUpdateOwner={handleBulkUpdateOwner}
          onBulkUpdateDate={handleBulkUpdateDate}
          statusOptions={STATUS_OPTIONS}
          ownerOptions={uniqueOwners}
        />
      )}

      <div className="spreadsheet-container">
        <table className="spreadsheet-table">
          <thead>
            <tr>
              <th style={{ width: 40 }} className="checkbox-header">
                <input
                  type="checkbox"
                  checked={filteredContacts.length > 0 && selectedContacts.size === filteredContacts.length}
                  onChange={handleSelectAll}
                  title={selectedContacts.size === filteredContacts.length ? 'Deselect all' : 'Select all'}
                />
              </th>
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
                <td colSpan={COLUMNS.length + 2}>
                  <div className="empty-state">
                    <span>No contacts found</span>
                    <span>Add your first contact to get started</span>
                  </div>
                </td>
              </tr>
            ) : (
              contacts.map((contact, index) => (
                <tr key={contact.id} className={selectedContacts.has(contact.id) ? 'selected-row' : ''}>
                  <td className="checkbox-cell">
                    <input
                      type="checkbox"
                      checked={selectedContacts.has(contact.id)}
                      onChange={(e) => handleSelectContact(contact.id, index, e)}
                      onClick={(e) => e.stopPropagation()}
                    />
                  </td>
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

      {showImportModal && (
        <CSVImportModal
          onClose={() => setShowImportModal(false)}
          onImportComplete={handleImportComplete}
        />
      )}
    </div>
  );
}

export default CRMSpreadsheet;
