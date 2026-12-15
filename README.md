# 📚 Ask My Notes

A simple AI web app that lets you upload PDF notes and ask questions about them. It searches your PDFs and answers using only what's in your notes, along with the source file and page number.

## What It Uses
- **Frontend:** React + Vite
- **Backend:** FastAPI (Python)
- **Vector Database:** ChromaDB (`notes_db/`)
- **PDF Reader:** `pypdf`
- **AI Model:** Groq (`openai/gpt-oss-120b`)

## How to Run

### 1. Backend
```bash
cd backend
python -m venv venv
# Activate venv (Windows): .\venv\Scripts\Activate.ps1
# Activate venv (Mac/Linux): source venv/bin/activate

pip install fastapi uvicorn groq chromadb pypdf python-dotenv python-multipart
```

Create a `backend/.env` file with your Groq API key:
```env
GROQ_API_KEY=your_api_key_here
```

Start the backend server:
```bash
uvicorn main:app --reload
```

### 2. Frontend
Open a second terminal:
```bash
cd frontend
npm install
npm run dev
```

Open the local URL shown in the terminal, upload a PDF using **📎 PDF**, and ask your question!
