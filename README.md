   # WorkforceHub — Multi-Tenant MERN Employee Management System

A production-ready **MERN (MongoDB, Express.js, React, Node.js)** Employee Management System built with **strict multi-tenant HR company isolation** and complete CRUD operations.

Each registered HR user represents an isolated company tenant. Every employee record is bound at the database level to the creating HR's `hrId`, ensuring zero cross-company data leakage.

---

## Table of Contents

1. [Architecture Overview](#1-architecture-overview)
2. [Folder Structure (File-by-File Breakdown)](#2-folder-structure-file-by-file-breakdown)
3. [Database Schema & Indexing Strategy](#3-database-schema--indexing-strategy)
4. [Multi-Tenant Data Isolation & Security Flow](#4-multi-tenant-data-isolation--security-flow)
5. [Authentication & Axios Interceptor Lifecycle](#5-authentication--axios-interceptor-lifecycle)
6. [REST API Reference](#6-rest-api-reference)
7. [Frontend Component & State Architecture](#7-frontend-component--state-architecture)
8. [Installation & Running Locally](#8-installation--running-locally)
9. [Interviewer Q&A Cheat Sheet](#9-interviewer-qa-cheat-sheet)

---

## 1. Architecture Overview

```text
┌─────────────────────────────┐         HTTPS / REST (JSON + Bearer JWT)         ┌──────────────────────────────┐
│   React + Vite Frontend     │ ───────────────────────────────────────────────► │   Express.js REST API        │
│   (http://localhost:5173)   │ ◄─────────────────────────────────────────────── │   (http://localhost:5000)    │
│                             │                                                  │                              │
│  • AuthContext + Protected  │                                                  │  • /api/auth (Public + /me)  │
│  • Axios Interceptors       │                                                  │  • verifyToken Middleware    │
│  • Dashboard + Modals       │                                                  │  • /api/employees (Scoped)   │
└─────────────────────────────┘                                                  └──────────────┬───────────────┘
                                                                                                │ Mongoose ODM
                                                                                                ▼
                                                                                 ┌──────────────────────────────┐
                                                                                 │   MongoDB Database           │
                                                                                 │   • hrusers collection       │
                                                                                 │   • employees collection     │
                                                                                 └──────────────────────────────┘
```

### Tech Stack
- **Frontend:** React 18 (Vite), React Router DOM v7, Tailwind CSS v4, Lucide React, Axios
- **Backend:** Node.js, Express.js v4, Mongoose v8, `jsonwebtoken`, `bcryptjs`, `cors`, `dotenv`
- **Database:** MongoDB (Local or MongoDB Atlas via `MONGO_URI`)

---

## 2. Folder Structure (File-by-File Breakdown)

```text
crud-app/
├── package.json                          # Root workspace scripts (concurrently runs backend + frontend)
├── .gitignore
├── README.md
├── backend/
│   ├── .env.example                      # Template for environment variables
│   ├── package.json                      # Backend dependencies & scripts
│   ├── server.js                         # Express entry point, CORS, routes, 404 & error middleware
│   ├── config/
│   │   └── db.js                         # Mongoose connection helper using MONGO_URI
│   ├── models/
│   │   ├── HRUser.js                     # HR tenant schema, bcrypt pre-save hook, comparePassword()
│   │   └── Employee.js                   # Employee schema, enums, hrId ref, compound unique index
│   ├── middleware/
│   │   └── authMiddleware.js             # verifyToken middleware extracting hrId & companyName
│   └── routes/
│       ├── authRoutes.js                 # POST /register, POST /login, GET /me
│       └── employeeRoutes.js             # Tenant-isolated GET, POST, PUT, DELETE /api/employees
└── frontend/
    ├── .env.example                      # VITE_API_URL template
    ├── index.html
    ├── package.json                      # Frontend dependencies & scripts
    ├── vite.config.js                    # Vite + React + Tailwind CSS v4 plugin config
    └── src/
        ├── main.jsx                      # React DOM root mount
        ├── index.css                     # Tailwind CSS entry & base typography
        ├── App.jsx                       # Router configuration & global context providers
        ├── api/
        │   └── axiosInstance.js          # Axios client with JWT request & 401 response interceptors
        ├── constants/
        │   └── employeeOptions.js        # Shared Department/Status enums & Tailwind badge mappings
        ├── context/
        │   ├── AuthContext.jsx           # Global auth state, localStorage sync, login/register/logout
        │   └── ToastContext.jsx          # Toast notification queue (success, error, info)
        ├── components/
        │   ├── ProtectedRoute.jsx        # Route guard redirecting unauthenticated users to /login
        │   ├── EmployeeModal.jsx         # Reusable Add/Edit modal with validation & pre-filled state
        │   └── DeleteConfirmModal.jsx    # Confirmation dialog preventing accidental deletions
        └── pages/
            ├── Login.jsx                 # HR sign-in page with validation & error banner
            ├── Register.jsx              # Company HR registration page with unique company check
            └── Dashboard.jsx             # Navbar, summary cards, search/filter toolbar, data table
```

---

## 3. Database Schema & Indexing Strategy

### `HRUser` Collection (`backend/models/HRUser.js`)
| Field | Type | Constraints | Purpose |
| --- | --- | --- | --- |
| `name` | String | Required, trimmed (2–100 chars) | HR manager's display name |
| `email` | String | Required, **unique**, lowercase, regex validated | Login identifier |
| `password` | String | Required, min 6 chars, **`select: false`** | Bcrypt-hashed password; excluded from default queries |
| `companyName` | String | Required, **unique**, trimmed (2–120 chars) | Tenant identifier displayed in UI & JWT |
| `createdAt` | Date | Default `Date.now` | Account creation timestamp |

**Why `select: false` on `password`?**  
Even if a developer writes `HRUser.findById(id)` without `.select('-password')`, Mongoose will never return the password hash. Only `POST /api/auth/login` explicitly opts in using `.select('+password')`.

---

### `Employee` Collection (`backend/models/Employee.js`)
| Field | Type | Constraints | Purpose |
| --- | --- | --- | --- |
| `hrId` | ObjectId | Ref: `HRUser`, **required**, **indexed** | Tenant foreign key isolating records per company |
| `employeeId` | String | Required, trimmed | Human-readable ID (e.g., `EMP-101`) |
| `fullName` | String | Required, trimmed | Employee's full name |
| `email` | String | Required, lowercase, regex validated | Work email |
| `phone` | String | Required, trimmed | Contact phone |
| `department` | String | Enum: `Engineering`, `HR`, `Sales`, `Marketing`, `Finance`, `Operations` | Organizational unit |
| `designation` | String | Required, trimmed | Job title |
| `salary` | Number | Required, `min: 0` | Annual compensation |
| `dateOfJoining` | Date | Required | Start date |
| `status` | String | Enum: `Active`, `On Leave`, `Terminated` (default: `Active`) | Employment state |

#### Crucial Indexing Details (Great Interview Talking Point!)
1. **Compound Unique Index (`{ hrId: 1, employeeId: 1 }, { unique: true }`):**
   - If `employeeId` had `unique: true` globally, **Company B** would fail to create `EMP-101` if **Company A** already had `EMP-101` — breaking multi-tenancy and leaking information about another company's IDs!
   - A **compound unique index** scopes uniqueness to `(hrId, employeeId)`: Company A and Company B can both have `EMP-101`, while Company A cannot create two `EMP-101` records.
2. **Compound Filter Index (`{ hrId: 1, department: 1, status: 1 }`):**
   - Speeds up company-scoped dashboard queries when filtering by department or status.

---

## 4. Multi-Tenant Data Isolation & Security Flow

Multi-tenancy is enforced at **four layers**, never relying solely on frontend filtering:

1. **JWT Identity Binding (`routes/authRoutes.js`):**
   - On `/register` or `/login`, the backend signs a JWT containing `{ hrId: hrUser._id, companyName: hrUser.companyName }`.
   - Because the token is cryptographically signed with `JWT_SECRET`, a client cannot tamper with `hrId` without invalidating the signature.
2. **Route-Level Auth Guard (`middleware/authMiddleware.js`):**
   - `router.use(verifyToken)` sits at the top of `employeeRoutes.js`. Every `/api/employees` endpoint verifies the Bearer token and sets `req.user = { hrId, companyName }`.
3. **Never Trust Client Tenant IDs (`pickEmployeeFields`):**
   - `POST /api/employees` and `PUT /api/employees/:id` explicitly whitelist allowed fields from `req.body` and **ignore any `hrId` sent by the client**. `hrId` is always injected server-side from `req.user.hrId`.
4. **Atomic Query-Level Ownership Checks:**
   - **Read:** `Employee.find({ hrId: req.user.hrId, ...filters })`
   - **Summary Aggregation:** `$match: { hrId: new mongoose.Types.ObjectId(req.user.hrId) }`
   - **Update:** `Employee.findOneAndUpdate({ _id: id, hrId: req.user.hrId }, ...)`
   - **Delete:** `Employee.findOneAndDelete({ _id: id, hrId: req.user.hrId })`
   - Notice we use `findOneAndUpdate` / `findOneAndDelete` with **both `_id` AND `hrId`** instead of `findByIdAndUpdate`. Even if Company B guesses a valid MongoDB `_id` belonging to Company A, MongoDB returns `null` and the API responds with `404` — preventing **IDOR (Insecure Direct Object Reference)** attacks.

---

## 5. Authentication & Axios Interceptor Lifecycle

1. **Login / Registration:**
   - `AuthContext` sends credentials via `axiosInstance.post('/auth/login' | '/auth/register')`.
   - On success, `token` (`ems_token`) and `user` (`ems_user`) are saved in `localStorage` and React state.
2. **Page Reload / App Startup:**
   - `AuthContext` reads `ems_token` from `localStorage` and calls `GET /api/auth/me` to confirm the token is still valid and refresh user metadata.
   - `<ProtectedRoute>` displays a loading spinner while `authLoading` is true, then renders `/dashboard` or redirects to `/login`.
3. **Automatic JWT Injection (Request Interceptor in `axiosInstance.js`):**
   - Before every API request leaves the browser, the interceptor reads `ems_token` from `localStorage` and attaches `Authorization: Bearer <token>`.
4. **Automatic Session Expiration Handling (Response Interceptor in `axiosInstance.js`):**
   - If a protected endpoint returns `401 Unauthorized` (e.g., expired or tampered token), the interceptor clears `localStorage` and dispatches a custom `auth:unauthorized` window event.
   - `AuthContext` listens for `auth:unauthorized`, clears React state, and `<ProtectedRoute>` automatically redirects to `/login` without a jarring full-page reload.
   - Requests to `/auth/login` and `/auth/register` are excluded from this redirect so invalid login attempts properly show an inline error banner.

---

## 6. REST API Reference

Base URL: `http://localhost:5000/api`

### Authentication Endpoints (`/api/auth`)
| Method | Endpoint | Access | Request Body | Response |
| --- | --- | --- | --- | --- |
| `POST` | `/api/auth/register` | Public | `{ name, email, password, companyName }` | `201` `{ message, token, user }` |
| `POST` | `/api/auth/login` | Public | `{ email, password }` | `200` `{ message, token, user }` |
| `GET` | `/api/auth/me` | Private | Header: `Authorization: Bearer <token>` | `200` `{ user }` |

### Employee Endpoints (`/api/employees`) — Requires `Authorization: Bearer <token>`
| Method | Endpoint | Query / Body | Behavior |
| --- | --- | --- | --- |
| `GET` | `/api/employees` | Query: `?search=&department=&status=` | Returns tenant-scoped `{ count, employees, summary }` |
| `POST` | `/api/employees` | Body: `{ employeeId, fullName, email, phone, department, designation, salary, dateOfJoining, status }` | Creates employee with `hrId: req.user.hrId`; returns `201` |
| `PUT` | `/api/employees/:id` | Body: same employee fields | Atomically updates if `{ _id, hrId }` matches; returns `200` or `404` |
| `DELETE` | `/api/employees/:id` | — | Atomically deletes if `{ _id, hrId }` matches; returns `200` or `404` |

### Health Check
- `GET /api/health` → `200 OK` `{ status: "ok", service: "employee-management-api", timestamp }`

---

## 7. Frontend Component & State Architecture

- **`Dashboard.jsx`:**
  - **Top Navbar:** Displays `user.companyName` prominently alongside HR name/email and Logout button.
  - **Summary Cards:** Displays company-wide `Total Employees`, `Active Employees` (with active percentage, on-leave, and terminated counts), and a 6-department breakdown computed via MongoDB `$facet` aggregation (so stats stay accurate even while table filters are active!).
  - **Toolbar:** 250ms debounced search input (matches name or Employee ID), Department dropdown, Status dropdown, Reset filters button, and `+ Add Employee` CTA.
  - **Responsive Table:** Shows Employee ID, Avatar + Name + Phone, Email, Department badge, Designation, formatted Salary, Joining Date, Status badge, and Edit / Delete buttons.
- **`EmployeeModal.jsx`:**
  - Single reusable modal for both **Create** and **Edit**. When `initialData` is passed, fields pre-fill automatically (converting ISO timestamps to `YYYY-MM-DD` for `<input type="date">`).
- **`DeleteConfirmModal.jsx`:**
  - Explicit confirmation dialog displaying the employee's name and ID before issuing `DELETE /api/employees/:id`.
- **`ToastContext.jsx`:**
  - Non-blocking toast notifications (`showSuccess`, `showError`, `showInfo`) with 4-second auto-dismiss.

---

## 8. Installation & Running Locally

### Prerequisites
- **Node.js** v18+ (tested on Node v22)
- **MongoDB** running locally (`mongodb://127.0.0.1:27017`) or a **MongoDB Atlas** connection string

### Step 1: Install Dependencies
From the project root (`crud-app/`):

```bash
# Install root devDependency (concurrently) + backend + frontend packages
npm run install:all
```

Or install each folder individually:
```bash
npm install
cd backend && npm install
cd ../frontend && npm install
```

### Step 2: Configure Environment Variables
1. Create `backend/.env` from `backend/.env.example`:
   ```bash
   cp backend/.env.example backend/.env
   ```
2. Update `backend/.env` with your MongoDB URI and a strong JWT secret:
   ```env
   PORT=5000
   NODE_ENV=development
   MONGO_URI=mongodb://127.0.0.1:27017/employee_crud_mern
   JWT_SECRET=your_super_secret_jwt_key_change_in_production_32chars
   JWT_EXPIRES_IN=7d
   CLIENT_URL=http://localhost:5173
   ```
3. *(Optional)* Copy `frontend/.env.example` to `frontend/.env` if your API runs on a non-default URL:
   ```env
   VITE_API_URL=http://localhost:5000/api
   ```

### Step 3: Run Both Servers Concurrently
From the project root (`crud-app/`):

```bash
npm run dev
```

This starts:
- **Backend API:** `http://localhost:5000` (with `nodemon` auto-reload)
- **Frontend Vite App:** `http://localhost:5173`

To run them in separate terminals instead:
```bash
# Terminal 1
npm run dev:backend

# Terminal 2
npm run dev:frontend
```

To build the frontend for production:
```bash
npm run build
```

---

## 9. Interviewer Q&A Cheat Sheet

**Q: How do you guarantee Company A cannot access or modify Company B's employees?**  
> Every `Employee` document has an indexed `hrId` referencing `HRUser`. The `verifyToken` middleware extracts `hrId` from the verified JWT into `req.user.hrId`. Every read, aggregation, update (`findOneAndUpdate`), and delete (`findOneAndDelete`) includes `{ hrId: req.user.hrId }` in the MongoDB filter, and `pickEmployeeFields` strips any client-supplied `hrId`.

**Q: Why use a compound index `{ hrId: 1, employeeId: 1 }` instead of `unique: true` on `employeeId`?**  
> Different companies independently use IDs like `EMP-101`. A global unique index would cause collisions across tenants and reveal whether another company already used an ID. The compound index enforces uniqueness *within* each company.

**Q: Why did you compute `summary` using MongoDB `$facet` aggregation on the backend instead of `employees.length` on the frontend?**  
> When an HR filters the table (e.g., searching `"Engineering"`), `employees` only contains filtered rows. Computing summary counts via `$facet` matched solely on `hrId` keeps the top KPI cards accurate for the entire company while the table displays filtered results.

**Q: Why exclude `/auth/login` and `/auth/register` inside the Axios 401 response interceptor?**  
> Entering a wrong password returns `401 Unauthorized`. If the interceptor treated every `401` as an expired session, a failed login attempt would clear storage or trigger a redirect loop instead of showing the form's error banner.

**Q: Why pass `{ new: true, runValidators: true }` to `findOneAndUpdate`?**  
> By default, Mongoose `findOneAndUpdate` returns the *pre-update* document and *skips* schema validators (like enums, min salary, and email regex). Setting both flags ensures updated documents are returned immediately and validated against schema rules.
