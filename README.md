# Dealer ELD

Extract the project and double-click `START_DEALER_ELD.cmd` on Windows with Node.js 18 or later. On macOS or Linux run `node run-local.cjs`. Open http://127.0.0.1:8765/ for the fleet workspace or http://127.0.0.1:8765/control/ for user administration.

Sign in with your existing Control web account to open Fleet overview. Managers and super admins can add companies. Operators, managers and super admins can add drivers and edit logs within their company access. Driver HOS shows backend records and receives live updates.

## Update an existing deployment

Merge the contents of the extracted project folder into the repository root on the branch used by the two deployments.

1. Deploy the Go service on Render with `backend` as its Root Directory and the existing PostgreSQL connection. The build command is `go mod tidy && go build -o neksus-api .`. The service applies its database migration at startup.
2. Publish the entire `frontend` directory on the existing fleet Vercel project, with `frontend` as its Root Directory.
3. Open the fleet website and sign in with your Control web account. Select a driver under Drivers to open Driver HOS. Accounts with limited company access see the companies assigned in Control.

The backend initializes a newly created driver with seven days of system-generated Off Duty history. New driver or device events appear in the live log as they arrive.

## Project directories

- `frontend/` contains the browser workspace. Deploy the complete directory together, including its JavaScript, CSS, and icon.
- `control/` contains the web account administration app.
- `backend/` contains the Go service and PostgreSQL migrations. The alerts endpoint supplies the log date for a linked event when available. Deploy this service to enable that field on an existing installation.
- `android-driver/` contains the Android driver app source.

Live sign-in requires a running backend and an allowed frontend origin in its CORS configuration. Local setup details are in `LOCAL_RUN_INSTRUCTIONS.txt`.
