# QueuePilot — Real-Time Queue & Appointment Management Platform

**Tagline:** *Smart Queues. Faster Service. Better Experiences.*

### Live Deployment
- **Web App (Vercel):** https://queue-management-system-mu-wheat.vercel.app
- **Public Lobby Display Board:** https://queue-management-system-mu-wheat.vercel.app/display
- **Backend API Health (Render):** https://queuepilot-api-3dbq.onrender.com/api/health
- **GitHub Repository:** https://github.com/vamsikrishna4244/QueueManagementSystem

QueuePilot is a full-stack **MERN + Socket.IO** platform built for clinics, banks, service centres, educational institutions, and support desks. It replaces physical waiting lines with digital appointments, atomic queue tokens, live queue positions, estimated wait times, role-scoped dashboards, and real-time lobby displays.

---

## 1. Project Overview

QueuePilot streamlines the complete service journey across **four authenticated roles** (**Customer**, **Staff**, **Receptionist**, **Admin**) plus an **anonymous public lobby display board** (`/display`). Every metric, chart, token position, attendance record, payroll entry, leave balance, and review is powered directly by live MongoDB data — no hardcoded dashboard statistics or nonfunctional controls.

---

## 2. Problem Statement

Traditional walk-in queues leave customers unsure of their wait time, turn order, or staff availability. Front-desk teams juggle manual registers for attendance and walk-ins, while staff members risk accidental duplicate token calls during busy hours. Administrators lack unified analytics and staff performance visibility.

QueuePilot solves these problems through:
- Online & walk-in appointment booking paired with atomic, unique daily queue tokens.
- Real-time queue position, currently serving token, and wait-time updates over Socket.IO.
- Concurrency-safe database constraints preventing duplicate active bookings or double-serving.
- Dedicated workflows for front-desk check-in, leave management, attendance, payroll, and analytics.

---

## 3. Project Objectives

- Enable customers to register, browse services with live ratings, book/reschedule/cancel appointments, track live tokens, and submit feedback.
- Give staff assigned-service live queues with safe atomic `Call Next`, `Serve`, `Complete`, `Skip`, `Recall`, and handover `Release` operations.
- Provide receptionists with a dedicated front-desk console for staff attendance, walk-in registration with live slot availability, leave tracking, and device-locked check-in requests.
- Equip administrators with service/staff/customer management, unified 360° staff profiles, dynamic holiday & settings configuration, payroll processing, audit logs, and analytics.
- Synchronize live updates across all portals and the public lobby display board via Socket.IO.

---

## 4. Key Features

### Queue & Appointment Management
- Six validated statuses: `Waiting`, `Called`, `Serving`, `Completed`, `Skipped`, `Cancelled`.
- One-step appointment booking creating the `Appointment` and `QueueToken` together for the selected date.
- Atomic daily token numbering via `QueueCounter` (`findOneAndUpdate` + `$inc`).
- Preferred staff selection with live availability, partial/full-day leave awareness, regular-staff indicator, and alternative staff/slot suggestions.
- Shift-handover **Release** action returning a token to `Waiting` without losing queue priority.
- Live estimated wait time calculation (`waitingCount * avgDurationMinutes`).

### Real-Time Updates & Notifications
- Authenticated Socket.IO rooms scoped per service and queue date.
- Public `/display` namespace broadcasting **anonymous token codes only** (no PII).
- Optional sound chime & TV fullscreen mode on the Lobby Display Board.
- In-app Notification Bell with unread badges, deduplicated "You're next!" alerts, and optional call sound.
- Live database-backed **Customer Support Chatbot** widget (`POST /api/chat`) answering wait time, booking, and service queries with zero external API keys.

### Workforce Operations
- **Attendance:** Staff cannot self-check in; Reception marks service staff attendance, and Admin approves **device-locked Receptionist check-in requests** bound via one-time enrollment codes (`AuthorizedDevice` + `X-Desk-Device-Token`).
- **Leaves & Holidays:** Full-day and partial-day leaves backed by an interactive Sun–Sat `HolidayCalendar`, annual quota enforcement, holiday blocking, and automatic conflict notifications.
- **Salaries & Payslips:** Monthly payroll tracking, bulk **Generate Month** and **Credit All Pending** operations, locked credited entries, CSV export, and printable payslips displaying live organization branding.
- **360° Staff & Receptionist Profile:** Unified `/admin/staff/:id` view aggregating personal info, workload, attendance history, customer ratings/reviews, leaves, salaries, check-in requests, tokens/walk-ins, and quick admin actions.

### Analytics, Ratings & Security
- Recharts dashboards with 7d/14d/30d/This Month/90d/Full Year/Custom presets, auto-grouping to monthly series for ranges > 60 days, status pie chart, service performance, and peak-hour service breakdown.
- Customer ratings for both service staff and receptionists (on walk-in bookings), visible in Admin Ratings, Staff/Reception **My Ratings**, and customer booking screens.
- Password hashing (`bcryptjs`), JWT authentication, role-based access control, Helmet security headers, auth rate limiting (`express-rate-limit`), NoSQL operator key rejection (`$` / `[$`), `express-validator` schemas, React `ErrorBoundary`, and full audit logging (`ActivityLog`).

---

## 5. User Roles & Permissions

| Role | Portal Base | Key Capabilities |
| --- | --- | --- |
| **Customer** | `/customer/*` | Register/login, browse services & ratings, book/reschedule/cancel appointments, view live position & serving token, receive call alerts, rate completed visits & walk-in reception, use live chatbot, search/export history, manage profile. |
| **Staff** | `/staff/*` | View assigned services only, manage live queue (`Call Next`, `Serve`, `Complete`, `Skip`, `Recall`, `Release`), view completed/skipped history & CSV reports, apply/cancel leaves, view attendance, salaries & payslips, view personal customer ratings. |
| **Receptionist** | `/reception/*` | View live front-desk service load, mark/check-out service staff attendance (strictly blocked from self-marking), register walk-ins after checking live staff/slot availability, reprint token slips, browse staff leaves & holiday calendar, send device-locked check-in requests, manage own leaves/attendance/salary/ratings. |
| **Admin** | `/admin/*` | Full oversight: live queue monitor, services CRUD, staff & receptionist management, **360° Team Profiles**, customers directory, attendance & check-in approvals, authorized device enrollment/revocation, bulk payroll & payslips, dynamic holidays & org settings, ratings, analytics & CSV/print export, audit logs, live sidebar pending badges. |
| **Public** | `/display` | Anonymous real-time Now Serving & Next Waiting lobby TV display with fullscreen mode and optional audio chime. |

---

## 6. Technology Stack

### Frontend
- **React 18** + **Vite 6** (JavaScript ES6+, HTML5, CSS3)
- **Bootstrap 5** + custom CSS (`client/src/styles/main.css`) — *no Tailwind CSS*
- **React Router DOM 7**, **Axios**, **Lucide React**, **Recharts**, **socket.io-client**

### Backend & Database
- **Node.js (ES Modules)** + **Express 5**
- **MongoDB** + **Mongoose 8** (replica set recommended for multi-document transactions)
- **Socket.IO 4**, **jsonwebtoken**, **bcryptjs**, **dotenv**, **cors**, **express-validator**
- *Justified security additions:* **helmet** (hardened HTTP headers) and **express-rate-limit** (brute-force protection on authentication routes)

---

## 7. System Architecture

```mermaid
flowchart LR
  subgraph Client["React + Vite + Bootstrap 5 Client (:5173)"]
    UI["Role Portals & Display Board"]
    API_C["Axios Client + JWT & Desk Token"]
    SOCK_C["Socket.IO Client"]
  end

  subgraph Server["Node.js + Express 5 API (:5000)"]
    MW["Helmet • CORS • NoSQL Guard • Auth/RBAC • Validators"]
    CTRL["Controllers & Business Services"]
    SOCK_S["Socket.IO Rooms & /display Namespace"]
  end

  subgraph DB["MongoDB + Mongoose 8"]
    COLS["Users • Services • Appointments • QueueTokens • QueueCounters\nAttendance • Leaves • Salaries • Holidays • OrgSettings\nAuthorizedDevices • CheckInRequests • ActivityLogs • Notifications"]
  end

  UI --> API_C --> MW --> CTRL --> COLS
  UI <--> SOCK_C <--> SOCK_S
  CTRL --> SOCK_S
```

---

## 8. Project Folder Structure

```text
QueueManagement/
├── client/
│   ├── src/
│   │   ├── components/         # ConfirmModal, CustomerChatWidget, DeskCheckInCard,
│   │   │                       # AdminCheckInPanel, ErrorBoundary, HolidayCalendar,
│   │   │                       # PasswordInput, ProtectedRoute, StarRow, StatCard, States, StatusBadge
│   │   ├── context/            # AuthContext, SocketContext
│   │   ├── layouts/            # AppLayout (responsive sidebar, topbar, badges, bell, logout)
│   │   ├── pages/
│   │   │   ├── admin/          # Dashboard, Services, Staff, StaffDetail (360°), Customers,
│   │   │   │                   # Attendance, Salaries, Appointments, Analytics, Ratings, Settings, Audit
│   │   │   ├── customer/       # Dashboard, Services, Appointments
│   │   │   ├── reception/      # Dashboard, Visitors, Leaves
│   │   │   ├── staff/          # Dashboard, Queue, History, Leave, Attendance, Salary
│   │   │   └── ...             # Login, Register, Forgot/Reset Password, DisplayBoard, MyRatings, Profile, NotFound
│   │   ├── services/api.js     # Axios instance with JWT & X-Desk-Device-Token headers
│   │   ├── styles/main.css     # Custom light SaaS styles & print media rules
│   │   ├── utils/              # calendar.js, csv.js (formula-injection safe), format.js
│   │   ├── App.jsx
│   │   └── main.jsx
│   ├── .env.example
│   └── package.json
├── server/
│   ├── src/
│   │   ├── config/db.js        # MongoDB connection & placeholder URI guard
│   │   ├── controllers/        # 12 domain controllers
│   │   ├── middleware/         # auth, validate, errorHandler
│   │   ├── models/             # 14 Mongoose schemas + partial unique indexes
│   │   ├── routes/             # 12 REST route modules
│   │   ├── services/           # appointmentService, availabilityService, queueService
│   │   ├── sockets/            # socketServer.js (auth rooms + /display namespace)
│   │   ├── utils/              # ApiError, asyncHandler, auditLogger, constants, dateHelper, holidays, jwt, seed, seedDemo
│   │   ├── validators/         # express-validator rules
│   │   ├── app.js
│   │   └── server.js
│   ├── tests/api.test.js       # 17 automated integration & concurrency tests
│   ├── .env.example
│   └── package.json
├── .gitignore
├── package.json                # Root helper scripts
└── README.md
```

---

## 9. Database Design

All schemas use Mongoose validation and `timestamps: true`. Key collections and constraints:

| Collection | Purpose | Key Relationships & Safety Indexes |
| --- | --- | --- |
| `users` | Customer, Staff, Receptionist, and Admin accounts | Unique `email`; `assignedServices` → `Service[]`; hashed `password` (`select: false`); index `{ role, isActive }`. |
| `services` | Service definitions, duration, capacity, status | Unique `name` & uppercase `code` (`^[A-Z0-9]{2,5}$`). |
| `appointments` | Online & walk-in bookings, ratings, reception attribution | Refs `customerId`, `serviceId`, `tokenId`, `preferredStaffId`, `assignedStaffId`, `bookedBy`. **Partial unique:** 1 active booking per customer/service/day; 1 active slot per preferred staff/date/time. |
| `queuetokens` | Daily queue tokens, counter label, lifecycle timestamps | Unique `{ serviceId, queueDate, tokenNumber }`; unique `appointmentId`. **Partial unique:** 1 active token per customer/service/day; **1 active `Called`/`Serving` token per staff/day**. Hot FIFO index `{ serviceId, queueDate, status, tokenNumber }`. |
| `queuecounters` | Atomic sequence generator per service per day | Unique `{ serviceId, queueDate }` incremented via atomic `$inc`. |
| `staffattendances` | Daily Present/Absent/On Leave/Holiday log + hours | Unique `{ staffId, date }`; tracks `checkInAt`, `checkOutAt`, `markedBy`. |
| `staffleaves` | Full-day and partial-day (`HH:MM`–`HH:MM`) leaves | Partial unique `{ staffId, date }` where `status: 'Active', isFullDay: true`. |
| `staffsalaries` | Monthly payroll, bonuses, deductions, payout ref | Unique `{ staffId, month }`; credited entries are locked against modification. |
| `authorizeddevices` | Enrolled Front-Desk PCs for receptionist check-in | SHA-256 hashed enrollment codes (15-min expiry) and permanent 256-bit device token hashes. |
| `checkinrequests` | Receptionist check-in approval queue | Partial unique `{ staffId, date }` for `Pending`/`Approved` requests. |
| `holidays` | Official & organization holidays | Unique `date` (`YYYY-MM-DD`). Auto-seeded with 2026–2027 defaults on startup. |
| `orgsettings` | Dynamic org name, leave quota, working hours, slot length | Singleton `key: 'default'`, cached live in `utils/holidays.js`. |
| `activitylogs` | Administrative & override audit trail | Indexed `{ createdAt: -1 }`, `{ action, createdAt: -1 }`. |
| `notifications` | Persistent per-user notification feed | Indexed `{ userId: 1, createdAt: -1 }`. |

---

## 10. API Documentation

Base URL: `http://localhost:5000/api` (all protected routes expect `Authorization: Bearer <JWT>`).

| Module | Method & Endpoint | Auth / Roles | Purpose |
| --- | --- | --- | --- |
| **Health** | `GET /health` | Public | Server & MongoDB readiness check |
| **Auth** | `POST /auth/register`, `POST /auth/login` | Public (rate-limited) | Customer registration & JWT login |
| | `POST /auth/forgot-password`, `POST /auth/reset-password` | Public (rate-limited) | Single-use hashed token password reset |
| | `GET /auth/me`, `PATCH /auth/profile`, `PATCH /auth/password`, `POST /auth/logout` | Authenticated | Profile, password change & logout |
| **Services** | `GET /services` | Authenticated | List services with live wait time, capacity & avg rating |
| | `GET /services/:id/availability` | Authenticated | Slot & staff availability, leave windows, ratings |
| | `POST /services`, `PATCH /services/:id`, `PATCH /services/:id/status` | Admin | Create, update, activate/deactivate services |
| **Appointments** | `POST /appointments`, `GET /appointments/my` | Customer | One-step booking; search, date-range & status filters |
| | `GET /appointments`, `GET /appointments/lookup-customers`, `POST /appointments/walk-in` | Admin / Receptionist | Search visitors & book walk-ins (`bookedBy` tracked) |
| | `PATCH /appointments/:id/reschedule`, `PATCH /appointments/:id/cancel`, `PATCH /appointments/:id/rate` | Owner / Admin | Reschedule, cancel, rate service & front desk |
| **Queue** | `GET /queue/display` | Public | Non-PII lobby board with org name & staff names |
| | `GET /queue/my-active` | Customer | Live active tokens, position & ETA |
| | `GET /queue/my-ratings` | Staff / Receptionist | Personal star distribution & customer reviews |
| | `GET /queue/staff/services`, `GET /queue/staff/stats`, `GET /queue/staff/report`, `GET /queue/staff/:serviceId` | Staff (or Admin for queue view) | Assigned queues, daily stats, custom CSV reports |
| | `POST /queue/staff/:serviceId/call-next` | Staff | Atomic FIFO next-token assignment |
| | `PATCH /queue/tokens/:tokenId/serve\|complete\|skip\|recall\|reannounce\|release` | Staff (recall: Staff/Admin) | Validated token state transitions & handover |
| **Attendance** | `GET /attendance/my` | Staff / Receptionist | Monthly or custom attendance history |
| | `GET /attendance`, `POST /attendance/mark`, `PATCH /attendance/:id/check-out`, `POST /attendance/check-out-all`, `PATCH /attendance/:id/correct-checkout` | Receptionist / Admin (self-marking blocked for receptionists) | Daily roster, full history, bulk check-out & missed check-out fixes |
| **Check-In Requests** | `POST /check-in-requests/enroll`, `POST /check-in-requests` | Receptionist + `X-Desk-Device-Token` | Device-locked enrollment & daily check-in request |
| | `POST /check-in-requests/devices/enroll-code`, `GET/DELETE /check-in-requests/devices`, `GET /check-in-requests`, `PATCH /check-in-requests/:id/review` | Admin | Manage desk devices & approve/reject check-ins |
| **Leaves** | `GET /leaves/my`, `POST /leaves`, `PATCH /leaves/:id/cancel` | Staff / Receptionist (cancel: owner/Admin) | Year quota, partial/full-day leaves & cancellations |
| | `GET /leaves` | Admin / Receptionist | Grouped balances & leave filtering |
| **Salaries** | `GET /salaries/my` | Staff / Receptionist | Personal payout history |
| | `GET /salaries`, `POST /salaries`, `PATCH /salaries/:id/credit`, `POST /salaries/generate-month`, `PATCH /salaries/credit-all` | Admin | Single & bulk payroll generation/crediting |
| **Holidays & Settings** | `GET /holidays` | Authenticated | Live holidays & org settings |
| | `POST /holidays`, `DELETE /holidays/:id`, `PATCH /holidays/settings` | Admin | Manage holidays, leave quota, working hours & branding |
| **Admin** | `GET /admin/users`, `GET /admin/customers`, `PATCH /admin/customers/:id/status`, `GET /admin/pending-counts` | Admin | User/customer management & sidebar badges |
| | `POST /admin/staff`, `PATCH /admin/staff/:id`, `PATCH /admin/staff/:id/password`, `PATCH /admin/staff/:id/assignments` | Admin | Staff & receptionist lifecycle |
| | `GET /admin/queues`, `GET /admin/analytics`, `GET /admin/ratings`, `GET /admin/staff-workload`, `GET /admin/staff/:id/overview`, `GET /admin/audit-logs` | Admin | Monitor, analytics, ratings, 360° profile & searchable audit log |
| **Chat & Notifications** | `POST /chat`, `GET /notifications`, `PATCH /notifications/read-all` | Authenticated (`chat`: Customer) | Live chatbot & persistent alerts |

*Common errors:* `400` validation/range/NoSQL key errors • `401` missing/invalid JWT • `403` role or ownership violation • `404` missing record • `409` duplicate active booking, leave conflict, double-credit, or invalid status jump.

---

## 11. Installation & Environment Configuration

### Prerequisites
- Node.js `v20+` (note: Mongoose 8 is pinned for Node `v20.9.x` compatibility)
- MongoDB Atlas **or** local MongoDB replica set (`rs0` enables multi-document transactions)

### Setup
```bash
git clone https://github.com/vamsikrishna4244/QueueManagementSystem.git
cd QueueManagementSystem

# Install backend & frontend dependencies
npm --prefix server install
npm --prefix client install
```

### Environment Variables
Copy the example files and fill in your own values (**never commit `.env` files**):

```bash
# Backend: copy server/.env.example -> server/.env
# Required keys: PORT, MONGO_URI, JWT_SECRET, JWT_EXPIRES_IN, CLIENT_URL, QUEUE_TIMEZONE

# Frontend: copy client/.env.example -> client/.env
# Required keys: VITE_API_URL, VITE_SOCKET_URL
```

*(Optional local seed)*:
```bash
npm run seed
npm run seed:demo
```

---

## 12. Running the Application

Run backend and frontend in separate terminals:

```bash
# Terminal 1 — Backend API (http://localhost:5000)
npm --prefix server run start
# (or `npm --prefix server run dev` on Node versions where `--watch` is stable)

# Terminal 2 — Frontend Vite Dev Server (http://localhost:5173)
npm --prefix client run dev
```

Production build check:
```bash
npm run build
```

Useful URLs:
- Portal Login: `http://localhost:5173`
- Public Lobby Display Board: `http://localhost:5173/display`
- API Health Check: `http://localhost:5000/api/health`

### Demo Login Credentials (Local / Evaluation)

> *Note: These are sample application accounts created by `npm run seed` / `npm run seed:demo` for local evaluation and testing. Change all passwords before using real user data.*

| Role | Name | Email | Password |
| --- | --- | --- | --- |
| **Admin** | QueuePilot Admin | `admin@queuepilot.local` | `Admin@1234` |
| **Receptionist** | Priya Nair | `reception@queuepilot.local` | `Reception@1234` |
| **Staff** (`GEN`, `DEN`) | Maya Patel | `staff.clinic@queuepilot.local` | `Staff@1234` |
| **Staff** (`DEN`) | Dr. Kabir Rao | `staff.dental@queuepilot.local` | `Staff@1234` |
| **Staff** (`BIL`, `LAB`) | Arjun Verma | `staff.desk@queuepilot.local` | `Staff@1234` |
| **Staff** (`CAR`, `GEN`) | Dr. Anjali Menon | `staff.cardio@queuepilot.local` | `Staff@1234` |
| **Staff** (`PHR`, `LAB`) | Rohan Kulkarni | `staff.pharmacy@queuepilot.local` | `Staff@1234` |
| **Customer** | Riya Sharma | `customer@queuepilot.local` | `Customer@1234` |

*(Additional seeded demo customer accounts also use `Customer@1234`.)*

---

## 13. Screenshots

### Public Lobby Display Board & Login
![Public Lobby Display Board](docs/screenshots/display-board.png)
![Login Screen](docs/screenshots/login.png)

### Customer Portal (Live Tracking & Support Chatbot)
![Customer Dashboard](docs/screenshots/customer-dashboard.png)

### Staff Live Queue Console
![Staff Live Queue](docs/screenshots/staff-queue.png)

### Reception Front Desk (Attendance & Device-Locked Check-In)
![Reception Front Desk](docs/screenshots/reception-desk.png)

### Admin Dashboard, Full-Year Analytics & 360° Staff Profile
![Admin Dashboard](docs/screenshots/admin-dashboard.png)
![Admin Analytics — Full Year 2026](docs/screenshots/admin-analytics.png)
![Admin 360° Staff Profile](docs/screenshots/admin-staff-360.png)

---

## 14. Testing Details

Run the automated backend integration & concurrency suite:

```bash
npm test
```

Latest verified result: **17/17 tests passed, 0 failed** (`server/tests/api.test.js`, Node built-in test runner):
1. Helmet security headers & DB readiness (`/api/health`).
2. Unauthenticated request rejection (`401`).
3. Password change validation & wrong current password rejection.
4. Single-use forgot/reset password flow without email enumeration.
5. Admin staff password reset.
6. Parallel duplicate active booking prevention & sequential unique tokens.
7. Out-of-hours slot rejection & preferred staff availability suggestions.
8. Concurrent `call-next` assigning distinct FIFO tokens, hijack prevention, future/leave guards.
9. Skip, recall back to `Waiting`, serve, complete & invalid transition rejection.
10. Non-PII public display board with handling staff name.
11. Admin appointment search, custom date range, peak-hour services, staff performance & audit logs.
12. Partial-day & full-day staff leave blocking bookings, suggesting alternatives & notifying customers.
13. Blocking staff self check-in & holiday `Present` marks; Admin/Reception mark, check-out & reports.
14. Salary creation, crediting with timestamp, credited lock & staff salary history.
15. Shift-handover token release, `myLeavesToday` awareness & missed check-out correction.
16. Receptionist role permissions & live customer chatbot responses.
17. Device-locked receptionist check-in requests with Admin approval.

Frontend production bundle verification:
- `npm run build` passed cleanly with **0 errors**.
- `/` login screen and `/display` live board verified in headless Chrome with **0 console errors**.

---

## 15. Code0 VS Code Extension Usage

Documented below are the **actual development activities** performed using the **Code0** VS Code extension (`frigga.code0`):

| # | Task & File | Prompt Given to Code0 | How Code0 Assisted | Changes Made | Independent Verification |
| --- | --- | --- | --- | --- | --- |
| 1 | Backend startup & graceful shutdown walkthrough (`server/src/server.js`) | *"Explain server/src/server.js step by step for a beginner: how MongoDB connects, how holidays are seeded, how Socket.IO attaches to HTTP, and how graceful shutdown works."* | Produced a step-by-step walkthrough covering `dotenv`, single-port HTTP + Socket.IO attachment, `connectDB()`, empty-collection holiday/settings seeding behavior, and `SIGINT`/`SIGTERM` shutdown with the 8-second timeout fallback. | None (understanding & verification task). | Verified `http://localhost:5000/api/health` returned `"database": "connected"` and `"status": "ok"`. |
| 2 | Role handling & accessibility review (`client/src/pages/MyRatingsPage.jsx`) | *"Review client/src/pages/MyRatingsPage.jsx. Check how it handles both Staff and Receptionist roles, loading/empty/error states, and suggest one improvement to readability or accessibility."* | Audited `user.role === 'receptionist'` branching, loading/empty/error UI states, and identified missing accessible `<label>` names on the star-filter `<select>` and search `<input>` (placeholders alone are unreliable for screen readers). | Added `visually-hidden` `<label htmlFor="...">` elements and matching `id`s (`my-ratings-star-filter`, `my-ratings-search`) in `client/src/pages/MyRatingsPage.jsx`. | Verified clean production build (`npm run build`: **0 errors** in `10.63s`). |

---

## 16. Known Limitations

- Password-reset emails log a single-use reset link to the server console in local development instead of dispatching via an external SMTP provider.
- The built-in customer chatbot uses deterministic MongoDB-backed intent matching rather than an LLM API (zero external API keys required).
- `mongoose` is pinned to `8.x` because local development uses Node `v20.9.0` (Mongoose `9.x` requires Node `>=20.19.0`).
- Local `node --watch` can loop repeatedly on some Windows Node `20.9.x` environments; `npm --prefix server run start` is recommended there.

---

## 17. Future Enhancements

- SMTP email / SMS / WhatsApp notifications for called tokens and password resets.
- Multi-branch / multi-tenant organization support with branch-specific queues and holidays.
- QR code token slips and mobile check-in scanning at reception.
- Automated Playwright end-to-end browser tests in CI/CD (GitHub Actions).
- Exportable PDF payslips and scheduled monthly payroll reports.

---

## 18. License

This project is licensed under the [MIT License](LICENSE).
