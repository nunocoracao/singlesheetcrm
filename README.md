# SingleSheet CRM

A simple, spreadsheet-style CRM for managing sales contacts. Built with React frontend and FastAPI backend, fully containerized with Docker.

## Features

- Spreadsheet-like interface for managing contacts
- Inline cell editing with auto-save
- Multi-column filtering (status, owner, date range)
- Global search across all fields
- CSV import with duplicate detection
- CSV export (all or filtered contacts)
- Bulk operations (delete, update status/owner)
- Resizable columns
- URL-based filter persistence

### Contact Fields

| Field | Description |
|-------|-------------|
| Status | Lead, Contacted, Qualified, Proposal, Negotiation, Closed Won, Closed Lost |
| Owner | Sales rep responsible for the contact |
| Company | Company name |
| Primary Contact | Main contact person |
| Role | Contact's job title/role |
| Email | Email address (unique, used for duplicate detection) |
| LinkedIn | LinkedIn profile URL |
| Other Contacts (2) | Additional contact information |
| Last Interaction | Date of most recent interaction |
| Notes | Free-form notes |
| Sales Navigator Person | LinkedIn Sales Navigator person URL |
| Sales Navigator Company | LinkedIn Sales Navigator company URL |

## Prerequisites

- [Docker](https://docs.docker.com/get-docker/)
- [Docker Compose](https://docs.docker.com/compose/install/)

## Quick Start

1. Clone the repository and navigate to the project directory

2. Start the application:
   ```bash
   docker-compose up
   ```

3. Access the CRM at **http://localhost:3000**

That's it! The database is automatically initialized on first run.

## Services

| Service | URL | Description |
|---------|-----|-------------|
| Frontend | http://localhost:3000 | React web application |
| Backend API | http://localhost:8000 | FastAPI REST API |
| API Docs | http://localhost:8000/docs | Interactive API documentation |
| Database | localhost:5432 | PostgreSQL database |

## Docker Commands

```bash
# Start all services
docker-compose up

# Start in background (detached mode)
docker-compose up -d

# Stop all services
docker-compose down

# Rebuild containers (after code changes)
docker-compose up --build

# View logs
docker-compose logs -f

# View logs for specific service
docker-compose logs -f backend
```

## Configuration

Default configuration works out of the box. To customize, copy `env.template` to `.env`:

```bash
cp env.template .env
```

Available environment variables:

| Variable | Default | Description |
|----------|---------|-------------|
| POSTGRES_USER | crm | Database username |
| POSTGRES_PASSWORD | crm_password | Database password |
| POSTGRES_DB | singlesheetcrm | Database name |

## Data Persistence

Data is stored in a Docker volume named `postgres_data`. This means:
- Data persists across container restarts
- Data persists when you run `docker-compose down`
- Data is **deleted** when you run `docker-compose down -v`

### Backup Data

```bash
# Create a backup
docker exec singlesheetcrm-db pg_dump -U crm singlesheetcrm > backup.sql

# With timestamp
docker exec singlesheetcrm-db pg_dump -U crm singlesheetcrm > backup_$(date +%Y%m%d_%H%M%S).sql
```

### Restore Data

```bash
# Restore from backup
docker exec -i singlesheetcrm-db psql -U crm singlesheetcrm < backup.sql
```

## Importing Contacts

### Via CSV Import

1. Click "Import CSV" in the toolbar
2. Select your CSV file
3. Map CSV columns to CRM fields
4. Choose duplicate handling strategy
5. Click Import

The importer detects duplicates by email address and lets you skip, update, or create new records.

### CSV Format

Your CSV should have headers. Example:

```csv
Email,Company,Primary Contact,Role,Status
john@example.com,Acme Inc,John Doe,CEO,Lead
jane@example.com,Tech Corp,Jane Smith,CTO,Contacted
```

### Via API

```bash
curl -X POST "http://localhost:8000/api/contacts" \
  -H "Content-Type: application/json" \
  -d '{
    "email": "contact@example.com",
    "company": "Example Corp",
    "primary_contact": "John Doe",
    "status": "Lead"
  }'
```

## Troubleshooting

### Port already in use

If you see "port already in use" errors:

```bash
# Check what's using the port
lsof -i :3000
lsof -i :8000

# Kill the process or change ports in docker-compose.yaml
```

### Database connection errors

If the backend can't connect to the database:

```bash
# Restart services
docker-compose down
docker-compose up

# Check database logs
docker-compose logs db
```

### Reset everything

To completely reset the application (deletes all data):

```bash
docker-compose down -v
docker-compose up --build
```

### Container won't start

```bash
# Check for errors
docker-compose logs

# Rebuild from scratch
docker-compose down
docker-compose build --no-cache
docker-compose up
```

## Development

The application runs in development mode with hot-reloading:
- Frontend changes: Automatically reflected in browser
- Backend changes: Server auto-restarts

Source code is mounted as volumes, so you can edit files locally and see changes immediately.

## License

MIT
