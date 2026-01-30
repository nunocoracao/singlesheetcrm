"""SingleSheet CRM API - Main application entry point."""
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
import os

from routes import router as contacts_router

app = FastAPI(
    title="SingleSheet CRM API",
    version="1.0.0",
    description="A simple single-sheet CRM API for managing sales contacts",
)

# CORS configuration
origins = os.getenv("CORS_ORIGINS", "http://localhost:3000").split(",")
app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Include routes
app.include_router(contacts_router)


@app.get("/")
def root():
    """Root endpoint with API information."""
    return {
        "message": "SingleSheet CRM API",
        "status": "running",
        "docs": "/docs",
        "version": "1.0.0",
    }


@app.get("/health")
def health_check():
    """Health check endpoint."""
    return {"status": "healthy"}
