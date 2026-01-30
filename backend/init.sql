-- Initial database setup for SingleSheet CRM

CREATE TABLE IF NOT EXISTS contacts (
    id SERIAL PRIMARY KEY,
    status VARCHAR(50),
    owner VARCHAR(100),
    company VARCHAR(200),
    primary_contact VARCHAR(200),
    role VARCHAR(100),
    email VARCHAR(200) UNIQUE,
    linkedin VARCHAR(500),
    other_contacts_1 TEXT,
    other_contacts_2 TEXT,
    last_interaction DATE,
    notes TEXT,
    sales_navigator_person VARCHAR(500),
    sales_navigator_company VARCHAR(500),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Index on email for duplicate checking
CREATE INDEX IF NOT EXISTS idx_contacts_email ON contacts(email);

-- Index on company for quick lookups
CREATE INDEX IF NOT EXISTS idx_contacts_company ON contacts(company);
