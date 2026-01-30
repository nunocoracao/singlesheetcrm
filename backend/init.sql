-- Initial database setup for SingleSheet CRM

-- Create ENUM type for contact status
DO $$ BEGIN
    CREATE TYPE contact_status AS ENUM (
        'Lead',
        'Contacted',
        'Qualified',
        'Proposal',
        'Negotiation',
        'Closed Won',
        'Closed Lost'
    );
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

-- Create contacts table with all CRM fields
CREATE TABLE IF NOT EXISTS contacts (
    id SERIAL PRIMARY KEY,
    status contact_status DEFAULT 'Lead',
    owner VARCHAR(100),
    company VARCHAR(200),
    primary_contact VARCHAR(200),
    role VARCHAR(100),
    email VARCHAR(200) UNIQUE NOT NULL,
    linkedin VARCHAR(500),
    other_contacts_1 TEXT,
    other_contacts_2 TEXT,
    last_interaction DATE,
    notes TEXT,
    sales_navigator_person VARCHAR(500),
    sales_navigator_company VARCHAR(500),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Index on email for duplicate checking (enforced by UNIQUE constraint)
CREATE INDEX IF NOT EXISTS idx_contacts_email ON contacts(email);

-- Index on company for quick lookups
CREATE INDEX IF NOT EXISTS idx_contacts_company ON contacts(company);

-- Index on status for filtering
CREATE INDEX IF NOT EXISTS idx_contacts_status ON contacts(status);

-- Index on owner for filtering by sales rep
CREATE INDEX IF NOT EXISTS idx_contacts_owner ON contacts(owner);

-- Function to automatically update updated_at timestamp
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = CURRENT_TIMESTAMP;
    RETURN NEW;
END;
$$ language 'plpgsql';

-- Trigger to call the function before updates
DROP TRIGGER IF EXISTS update_contacts_updated_at ON contacts;
CREATE TRIGGER update_contacts_updated_at
    BEFORE UPDATE ON contacts
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at_column();

-- Comment on table and columns for documentation
COMMENT ON TABLE contacts IS 'CRM contacts table - single sheet view of all sales contacts';
COMMENT ON COLUMN contacts.status IS 'Sales pipeline status: Lead, Contacted, Qualified, Proposal, Negotiation, Closed Won, Closed Lost';
COMMENT ON COLUMN contacts.owner IS 'Sales rep or account owner responsible for this contact';
COMMENT ON COLUMN contacts.company IS 'Company name';
COMMENT ON COLUMN contacts.primary_contact IS 'Primary contact person name';
COMMENT ON COLUMN contacts.role IS 'Job title or role of the primary contact';
COMMENT ON COLUMN contacts.email IS 'Email address (unique - used for duplicate detection)';
COMMENT ON COLUMN contacts.linkedin IS 'LinkedIn profile URL';
COMMENT ON COLUMN contacts.other_contacts_1 IS 'Additional contact information (person 1)';
COMMENT ON COLUMN contacts.other_contacts_2 IS 'Additional contact information (person 2)';
COMMENT ON COLUMN contacts.last_interaction IS 'Date of last interaction with this contact';
COMMENT ON COLUMN contacts.notes IS 'Free-form notes about the contact';
COMMENT ON COLUMN contacts.sales_navigator_person IS 'Sales Navigator link for the person';
COMMENT ON COLUMN contacts.sales_navigator_company IS 'Sales Navigator link for the company';
