# NeuroGuard 360

**AI-Based Early Detection of Neurological Stress and Seizure-Related Risk Patterns** *(Research & Educational Prototype — Not a Medical Diagnostic Device)*

## Architecture
- **Frontend**: React 18, Tailwind CSS, Chart.js (`react-chartjs-2`), Lucide Icons, Vite
- **Backend**: Python FastAPI, Uvicorn, SQLite (`backend/neuroguard360.db`), ReportLab PDF Generator
- **Signal Processing & ML**: NumPy, Pandas, SciPy (Butterworth bandpass, notch filtering, Welch PSD, Hjorth parameters), Scikit-learn (`StandardScaler` + `RandomForestClassifier`)

## Quick Start
Double-click `Start-NeuroGuard360.bat` or run manually:

1. **Backend**:
   ```powershell
   .\.venv\Scripts\python.exe -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
   ```
2. **Frontend**:
   ```powershell
   $env:Path = "$PWD\.tools\node;" + $env:Path
   cd frontend
   ..\.tools\node\npm.cmd run dev
   ```

Open **http://localhost:5173** in your browser.

## Demo Accounts
- **Patient**: `patient@neuroguard.demo` / `DemoPatient@123`
- **Caregiver**: `caregiver@neuroguard.demo` / `DemoCaregiver@123`
- **Admin**: `admin@neuroguard.demo` / `DemoAdmin@123`
