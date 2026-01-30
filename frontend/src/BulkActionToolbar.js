import React, { useState } from 'react';
import './BulkActionToolbar.css';

function BulkActionToolbar({
  selectedCount,
  totalCount,
  onClearSelection,
  onBulkDelete,
  onBulkUpdateStatus,
  onBulkUpdateOwner,
  onBulkUpdateDate,
  statusOptions,
  ownerOptions
}) {
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [showStatusModal, setShowStatusModal] = useState(false);
  const [showOwnerModal, setShowOwnerModal] = useState(false);
  const [showDateModal, setShowDateModal] = useState(false);
  const [selectedStatus, setSelectedStatus] = useState('');
  const [selectedOwner, setSelectedOwner] = useState('');
  const [newOwner, setNewOwner] = useState('');
  const [selectedDate, setSelectedDate] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);

  const handleDelete = async () => {
    setLoading(true);
    try {
      const res = await onBulkDelete();
      setResult({
        type: 'success',
        message: `Successfully deleted ${res.deleted} contact${res.deleted !== 1 ? 's' : ''}.`,
        details: res
      });
    } catch (err) {
      setResult({
        type: 'error',
        message: 'Failed to delete contacts. Please try again.',
        details: err.message
      });
    } finally {
      setLoading(false);
      setShowDeleteConfirm(false);
    }
  };

  const handleStatusUpdate = async () => {
    if (!selectedStatus) return;
    setLoading(true);
    try {
      const res = await onBulkUpdateStatus(selectedStatus);
      setResult({
        type: 'success',
        message: `Successfully updated status to "${selectedStatus}" for ${res.updated} contact${res.updated !== 1 ? 's' : ''}.`,
        details: res
      });
    } catch (err) {
      setResult({
        type: 'error',
        message: 'Failed to update status. Please try again.',
        details: err.message
      });
    } finally {
      setLoading(false);
      setShowStatusModal(false);
      setSelectedStatus('');
    }
  };

  const handleOwnerUpdate = async () => {
    const ownerValue = selectedOwner === '__new__' ? newOwner : selectedOwner;
    if (!ownerValue) return;
    setLoading(true);
    try {
      const res = await onBulkUpdateOwner(ownerValue);
      setResult({
        type: 'success',
        message: `Successfully updated owner to "${ownerValue}" for ${res.updated} contact${res.updated !== 1 ? 's' : ''}.`,
        details: res
      });
    } catch (err) {
      setResult({
        type: 'error',
        message: 'Failed to update owner. Please try again.',
        details: err.message
      });
    } finally {
      setLoading(false);
      setShowOwnerModal(false);
      setSelectedOwner('');
      setNewOwner('');
    }
  };

  const handleDateUpdate = async () => {
    if (!selectedDate) return;
    setLoading(true);
    try {
      const res = await onBulkUpdateDate(selectedDate);
      setResult({
        type: 'success',
        message: `Successfully updated last interaction date for ${res.updated} contact${res.updated !== 1 ? 's' : ''}.`,
        details: res
      });
    } catch (err) {
      setResult({
        type: 'error',
        message: 'Failed to update date. Please try again.',
        details: err.message
      });
    } finally {
      setLoading(false);
      setShowDateModal(false);
      setSelectedDate('');
    }
  };

  const closeResult = () => {
    setResult(null);
  };

  return (
    <>
      <div className="bulk-action-toolbar">
        <div className="bulk-selection-info">
          <span className="selected-count">{selectedCount} selected</span>
          <button className="clear-selection-btn" onClick={onClearSelection}>
            Clear selection
          </button>
        </div>

        <div className="bulk-actions">
          <button
            className="bulk-action-btn bulk-delete-btn"
            onClick={() => setShowDeleteConfirm(true)}
          >
            Delete Selected
          </button>
          <button
            className="bulk-action-btn"
            onClick={() => setShowStatusModal(true)}
          >
            Change Status
          </button>
          <button
            className="bulk-action-btn"
            onClick={() => setShowOwnerModal(true)}
          >
            Change Owner
          </button>
          <button
            className="bulk-action-btn"
            onClick={() => setShowDateModal(true)}
          >
            Update Last Interaction
          </button>
        </div>
      </div>

      {/* Delete Confirmation Modal */}
      {showDeleteConfirm && (
        <div className="modal-overlay" onClick={() => setShowDeleteConfirm(false)}>
          <div className="bulk-modal" onClick={(e) => e.stopPropagation()}>
            <h3>Confirm Delete</h3>
            <p>
              Are you sure you want to delete <strong>{selectedCount}</strong> contact{selectedCount !== 1 ? 's' : ''}?
            </p>
            <p className="warning-text">This action cannot be undone.</p>
            <div className="modal-actions">
              <button
                className="btn-secondary"
                onClick={() => setShowDeleteConfirm(false)}
                disabled={loading}
              >
                Cancel
              </button>
              <button
                className="btn-danger"
                onClick={handleDelete}
                disabled={loading}
              >
                {loading ? 'Deleting...' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Status Change Modal */}
      {showStatusModal && (
        <div className="modal-overlay" onClick={() => setShowStatusModal(false)}>
          <div className="bulk-modal" onClick={(e) => e.stopPropagation()}>
            <h3>Change Status</h3>
            <p>
              Update status for <strong>{selectedCount}</strong> contact{selectedCount !== 1 ? 's' : ''}:
            </p>
            <select
              className="bulk-select"
              value={selectedStatus}
              onChange={(e) => setSelectedStatus(e.target.value)}
            >
              <option value="">Select a status...</option>
              {statusOptions.map(status => (
                <option key={status} value={status}>{status}</option>
              ))}
            </select>
            <div className="modal-actions">
              <button
                className="btn-secondary"
                onClick={() => {
                  setShowStatusModal(false);
                  setSelectedStatus('');
                }}
                disabled={loading}
              >
                Cancel
              </button>
              <button
                className="btn-primary"
                onClick={handleStatusUpdate}
                disabled={loading || !selectedStatus}
              >
                {loading ? 'Updating...' : 'Update Status'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Owner Change Modal */}
      {showOwnerModal && (
        <div className="modal-overlay" onClick={() => setShowOwnerModal(false)}>
          <div className="bulk-modal" onClick={(e) => e.stopPropagation()}>
            <h3>Change Owner</h3>
            <p>
              Update owner for <strong>{selectedCount}</strong> contact{selectedCount !== 1 ? 's' : ''}:
            </p>
            <select
              className="bulk-select"
              value={selectedOwner}
              onChange={(e) => setSelectedOwner(e.target.value)}
            >
              <option value="">Select an owner...</option>
              {ownerOptions.map(owner => (
                <option key={owner} value={owner}>{owner}</option>
              ))}
              <option value="__new__">+ Add new owner</option>
            </select>
            {selectedOwner === '__new__' && (
              <input
                type="text"
                className="bulk-input"
                placeholder="Enter new owner name"
                value={newOwner}
                onChange={(e) => setNewOwner(e.target.value)}
              />
            )}
            <div className="modal-actions">
              <button
                className="btn-secondary"
                onClick={() => {
                  setShowOwnerModal(false);
                  setSelectedOwner('');
                  setNewOwner('');
                }}
                disabled={loading}
              >
                Cancel
              </button>
              <button
                className="btn-primary"
                onClick={handleOwnerUpdate}
                disabled={loading || (!selectedOwner || (selectedOwner === '__new__' && !newOwner))}
              >
                {loading ? 'Updating...' : 'Update Owner'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Date Update Modal */}
      {showDateModal && (
        <div className="modal-overlay" onClick={() => setShowDateModal(false)}>
          <div className="bulk-modal" onClick={(e) => e.stopPropagation()}>
            <h3>Update Last Interaction</h3>
            <p>
              Set last interaction date for <strong>{selectedCount}</strong> contact{selectedCount !== 1 ? 's' : ''}:
            </p>
            <input
              type="date"
              className="bulk-input"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
            />
            <div className="modal-actions">
              <button
                className="btn-secondary"
                onClick={() => {
                  setShowDateModal(false);
                  setSelectedDate('');
                }}
                disabled={loading}
              >
                Cancel
              </button>
              <button
                className="btn-primary"
                onClick={handleDateUpdate}
                disabled={loading || !selectedDate}
              >
                {loading ? 'Updating...' : 'Update Date'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Result Modal */}
      {result && (
        <div className="modal-overlay" onClick={closeResult}>
          <div className={`bulk-modal result-modal ${result.type}`} onClick={(e) => e.stopPropagation()}>
            <h3>{result.type === 'success' ? 'Success' : 'Error'}</h3>
            <p>{result.message}</p>
            {result.details && result.type === 'success' && (
              <div className="result-details">
                {result.details.not_found > 0 && (
                  <p className="result-warning">
                    {result.details.not_found} contact{result.details.not_found !== 1 ? 's were' : ' was'} not found.
                  </p>
                )}
                {result.details.errors > 0 && (
                  <p className="result-error">
                    {result.details.errors} error{result.details.errors !== 1 ? 's' : ''} occurred.
                  </p>
                )}
              </div>
            )}
            <div className="modal-actions">
              <button className="btn-primary" onClick={closeResult}>
                OK
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export default BulkActionToolbar;
