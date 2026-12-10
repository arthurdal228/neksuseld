# Dealer ELD

Extract the project and double-click `START_DEALER_ELD.cmd` on Windows with Node.js 18 or later. On macOS or Linux run `node run-local.cjs`. Open http://127.0.0.1:8765/ for the fleet workspace or http://127.0.0.1:8765/control/ for user administration.

The initial screen contains read-only sample fleet records. **Sign in** opens the existing fleet API. The web account determines company access and editing permissions. Existing Android package identifiers, API routes, and session keys are retained for compatibility.

## Project directories

- `frontend/` contains the browser workspace. Deploy the complete directory together, including its JavaScript, CSS, and icon.
- `control/` contains the web account administration app.
- `backend/` contains the Go service and PostgreSQL migrations. The alerts endpoint supplies the log date for a linked event when available. Deploy this service to enable that field on an existing installation.
- `android-driver/` contains the Android driver app source. The existing GitHub Actions workflow builds a debug APK.

Live sign-in requires a running backend and an allowed frontend origin in its CORS configuration. Local setup details are in `LOCAL_RUN_INSTRUCTIONS.txt`.
