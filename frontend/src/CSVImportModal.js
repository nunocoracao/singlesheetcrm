import React, { useState, useRef } from 'react';
import './CSVImportModal.css';

const API_URL = process.env.REACT_APP_API_URL || 'http://localhost:8000';

const CRM_FIELDS = [
  { key: '', label: '-- Skip this column --' },
  { key: 'status', label: 'Status' },
  { key: 'owner', label: 'Owner' },
  { key: 'company', label: 'Company' },
  { key: 'primary_contact', label: 'Primary Contact' },
  { key: 'role', label: 'Role' },
  { key: 'email', label: 'Email' },
  { key: 'linkedin', label: 'LinkedIn' },
  { key: 'other_contacts_1', label: 'Other Contacts' },
  { key: 'other_contacts_2', label: 'Other Contacts 2' },
  { key: 'last_interaction', label: 'Last Interaction' },
  { key: 'notes', label: 'Notes' },
  { key: 'sales_navigator_person', label: 'Sales Navigator Person' },
  { key: 'sales_navigator_company', label: 'Sales Navigator Company' },
];

function CSVImportModal({ onClose, onImportComplete }) {
  const [step, setStep] = useState('upload'); // 'upload', 'mapping', 'importing', 'results'
  const [file, setFile] = useState(null);
  const [previewData, setPreviewData] = useState(null);
  const [columnMapping, setColumnMapping] = useState({});
  const [duplicateAction, setDuplicateAction] = useState('skip');
  const [importResults, setImportResults] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);
  const fileInputRef = useRef(null);

  const handleFileSelect = (e) => {
    const selectedFile = e.target.files[0];
    if (selectedFile) {
      if (!selectedFile.name.endsWith('.csv')) {
        setError('Please select a CSV file');
        return;
      }
      setFile(selectedFile);
      setError(null);
    }
  };

  const handleUpload = async () => {
    if (!file) {
      setError('Please select a file');
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const formData = new FormData();
      formData.append('file', file);

      const response = await fetch(`${API_URL}/api/contacts/import/preview`, {
        method: 'POST',
        body: formData,
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.detail || 'Failed to parse CSV file');
      }

      const data = await response.json();
      setPreviewData(data);
      setColumnMapping(data.suggested_mapping);
      setStep('mapping');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleMappingChange = (csvColumn, crmField) => {
    setColumnMapping(prev => ({
      ...prev,
      [csvColumn]: crmField || null,
    }));
  };

  const handleImport = async () => {
    // Validate that email is mapped
    const emailMapped = Object.values(columnMapping).includes('email');
    if (!emailMapped) {
      setError('Email field must be mapped');
      return;
    }

    setLoading(true);
    setError(null);
    setStep('importing');

    try {
      // Read the file again to get all data
      const text = await file.text();
      const lines = text.split('\n');
      const headers = parseCSVLine(lines[0]);

      const data = [];
      for (let i = 1; i < lines.length; i++) {
        if (lines[i].trim()) {
          const values = parseCSVLine(lines[i]);
          const row = {};
          headers.forEach((header, idx) => {
            row[header] = values[idx] || '';
          });
          data.push(row);
        }
      }

      const response = await fetch(`${API_URL}/api/contacts/import`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          column_mapping: columnMapping,
          duplicate_action: duplicateAction,
          data: data,
        }),
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.detail || 'Import failed');
      }

      const results = await response.json();
      setImportResults(results);
      setStep('results');
    } catch (err) {
      setError(err.message);
      setStep('mapping');
    } finally {
      setLoading(false);
    }
  };

  // Simple CSV line parser that handles quoted values
  const parseCSVLine = (line) => {
    const result = [];
    let current = '';
    let inQuotes = false;

    for (let i = 0; i < line.length; i++) {
      const char = line[i];

      if (char === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (char === ',' && !inQuotes) {
        result.push(current.trim());
        current = '';
      } else {
        current += char;
      }
    }
    result.push(current.trim());
    return result;
  };

  const handleDone = () => {
    onImportComplete();
    onClose();
  };

  const renderUploadStep = () => (
    <div className="import-step upload-step">
      <h3>Upload CSV File</h3>
      <p className="step-description">
        Select a CSV file to import contacts. The file should have a header row with column names.
      </p>

      <div
        className={`file-drop-zone ${file ? 'has-file' : ''}`}
        onClick={() => fileInputRef.current?.click()}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept=".csv"
          onChange={handleFileSelect}
          style={{ display: 'none' }}
        />
        {file ? (
          <div className="file-info">
            <span className="file-icon">📄</span>
            <span className="file-name">{file.name}</span>
            <span className="file-size">({(file.size / 1024).toFixed(1)} KB)</span>
          </div>
        ) : (
          <div className="drop-zone-text">
            <span className="upload-icon">📁</span>
            <span>Click to select a CSV file</span>
          </div>
        )}
      </div>

      {error && <div className="import-error">{error}</div>}

      <div className="import-actions">
        <button className="btn-secondary" onClick={onClose}>Cancel</button>
        <button
          className="btn-primary"
          onClick={handleUpload}
          disabled={!file || loading}
        >
          {loading ? 'Processing...' : 'Continue'}
        </button>
      </div>
    </div>
  );

  const renderMappingStep = () => (
    <div className="import-step mapping-step">
      <h3>Map Columns</h3>
      <p className="step-description">
        Map CSV columns to CRM fields. {previewData?.total_rows} rows found.
      </p>

      <div className="mapping-section">
        <div className="mapping-table-container">
          <table className="mapping-table">
            <thead>
              <tr>
                <th>CSV Column</th>
                <th>Map To</th>
                <th>Preview</th>
              </tr>
            </thead>
            <tbody>
              {previewData?.headers.map((header, idx) => (
                <tr key={idx}>
                  <td className="csv-column">{header}</td>
                  <td>
                    <select
                      value={columnMapping[header] || ''}
                      onChange={(e) => handleMappingChange(header, e.target.value)}
                      className={columnMapping[header] === 'email' ? 'required-field' : ''}
                    >
                      {CRM_FIELDS.map(field => (
                        <option key={field.key} value={field.key}>
                          {field.label}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="preview-value">
                    {previewData?.preview_rows[0]?.[header] || '-'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="duplicate-options">
        <label>When a contact with the same email exists:</label>
        <div className="radio-group">
          <label className="radio-option">
            <input
              type="radio"
              name="duplicateAction"
              value="skip"
              checked={duplicateAction === 'skip'}
              onChange={(e) => setDuplicateAction(e.target.value)}
            />
            <span>Skip (keep existing)</span>
          </label>
          <label className="radio-option">
            <input
              type="radio"
              name="duplicateAction"
              value="update"
              checked={duplicateAction === 'update'}
              onChange={(e) => setDuplicateAction(e.target.value)}
            />
            <span>Update (overwrite existing)</span>
          </label>
        </div>
      </div>

      {error && <div className="import-error">{error}</div>}

      <div className="import-actions">
        <button className="btn-secondary" onClick={() => setStep('upload')}>Back</button>
        <button
          className="btn-primary"
          onClick={handleImport}
          disabled={loading}
        >
          Import {previewData?.total_rows} Contacts
        </button>
      </div>
    </div>
  );

  const renderImportingStep = () => (
    <div className="import-step importing-step">
      <h3>Importing...</h3>
      <div className="importing-spinner"></div>
      <p>Please wait while contacts are being imported.</p>
    </div>
  );

  const renderResultsStep = () => (
    <div className="import-step results-step">
      <h3>Import Complete</h3>

      <div className="results-summary">
        <div className="result-stat added">
          <span className="stat-number">{importResults?.added || 0}</span>
          <span className="stat-label">Added</span>
        </div>
        <div className="result-stat updated">
          <span className="stat-number">{importResults?.updated || 0}</span>
          <span className="stat-label">Updated</span>
        </div>
        <div className="result-stat skipped">
          <span className="stat-number">{importResults?.skipped || 0}</span>
          <span className="stat-label">Skipped</span>
        </div>
        <div className="result-stat errors">
          <span className="stat-number">{importResults?.errors || 0}</span>
          <span className="stat-label">Errors</span>
        </div>
      </div>

      {importResults?.results && importResults.results.length > 0 && (
        <div className="results-details">
          <h4>Details</h4>
          <div className="results-list">
            {importResults.results.slice(0, 50).map((result, idx) => (
              <div key={idx} className={`result-row ${result.status}`}>
                <span className="row-num">Row {result.row_number}</span>
                <span className="row-email">{result.email || '-'}</span>
                <span className={`row-status status-${result.status}`}>{result.status}</span>
                <span className="row-message">{result.message}</span>
              </div>
            ))}
            {importResults.results.length > 50 && (
              <div className="more-results">
                ... and {importResults.results.length - 50} more rows
              </div>
            )}
          </div>
        </div>
      )}

      <div className="import-actions">
        <button className="btn-primary" onClick={handleDone}>
          Done
        </button>
      </div>
    </div>
  );

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="import-modal" onClick={(e) => e.stopPropagation()}>
        <button className="modal-close" onClick={onClose}>&times;</button>
        <h2>Import Contacts from CSV</h2>

        <div className="import-progress">
          <div className={`progress-step ${step === 'upload' ? 'active' : ''} ${['mapping', 'importing', 'results'].includes(step) ? 'completed' : ''}`}>
            <span className="step-num">1</span>
            <span className="step-name">Upload</span>
          </div>
          <div className="progress-line"></div>
          <div className={`progress-step ${step === 'mapping' ? 'active' : ''} ${['importing', 'results'].includes(step) ? 'completed' : ''}`}>
            <span className="step-num">2</span>
            <span className="step-name">Map</span>
          </div>
          <div className="progress-line"></div>
          <div className={`progress-step ${['importing', 'results'].includes(step) ? 'active' : ''} ${step === 'results' ? 'completed' : ''}`}>
            <span className="step-num">3</span>
            <span className="step-name">Import</span>
          </div>
        </div>

        {step === 'upload' && renderUploadStep()}
        {step === 'mapping' && renderMappingStep()}
        {step === 'importing' && renderImportingStep()}
        {step === 'results' && renderResultsStep()}
      </div>
    </div>
  );
}

export default CSVImportModal;
