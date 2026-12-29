# St. John the Baptist Church — Sunday School & Service Management System

## Project Title & Executive Summary

**St. John the Baptist Church (El-Mearag) — Christian Education & Sunday School Management Platform** (*منظومة التربية الكنسية ومدارس الأحد*) is a full-stack, Arabic RTL-first Progressive Web App (PWA) designed to digitize church service administration, student (*Makhdomeen*) directories, servant and stage-supervisor coordination, weekly and seasonal attendance tracking, curriculum distribution, and parish outreach.

Built with **React 19**, **TypeScript**, **Vite**, **Tailwind CSS v4**, **Express**, and **Firebase (Authentication & Cloud Firestore)**, the platform replaces fragmented spreadsheets and manual attendance sheets with a real-time, role-scoped system featuring strict Firestore security rules, zero-dummy-data initialization, multi-class servant assignments, and mobile-first responsiveness.

---

## Key Features & Functional Workflows

### 1. Seed-Once Root Initialization & Servant Onboarding
- **Clean-Slate Bootstrap (`initializeRootAdmin`)**: The system ships with zero hardcoded accounts or trial records. On initial launch, when `/app_meta/root_status` has not been initialized, the login experience opens a one-time bootstrap flow to create the protected General Secretary (`amin_khedma_am`) root account.
- **Isolated Self-Registration Queue (`registerServant`)**: Prospective servants submit registration requests from the login page. Submissions use a temporary anonymous Firebase session strictly scoped to write into `/pending_registrations` and immediately sign out, preventing unapproved users from reading staff directories or accessing the application.
- **Admin Review & Isolated Provisioning (`approvePendingRegistration`)**: The General Secretary (or an authorized Admin Assistant) reviews pending requests, assigns roles and stages, and provisions the new servant's Firebase Authentication account via a secondary Firebase App instance (`Provisioner`) so the administrator's active session remains uninterrupted. Pending registration documents are immediately deleted upon approval or rejection.
- **Forced Password Rotation (`ForcePasswordChangeModal`)**: Accounts provisioned with temporary passwords (`isFirstLogin` / `mustChangePassword`) are gated upon login until the user sets a personal password.

### 2. Multi-Class Tree Hierarchy & Context Switcher
- **Per-Stage Role Assignments**: Servants can be assigned to one or multiple Sunday School stages (`assignments`), holding stage-specific roles (`amin_fasl`, `mosaed_amin`, `khadem`).
- **Structural Invariants**: Validation rules prevent duplicate stage assignments on a single account and strictly enforce a maximum of one `amin_fasl` (Stage Supervisor) per stage across the entire system.
- **Real-Time Context Switching (`ClassContextSwitcher`)**: Multi-stage servants can switch their active stage context from the header or sidebar, dynamically updating visible directories, attendance lists, announcements, and effective permissions (`effectiveRole`). General administrators can inspect all stages globally or scope into any individual stage.

### 3. Makhdomeen (Students) Directory & Annual Lifecycle
- **Comprehensive Student Profiles**: Tracks full name, gender, primary stage, secondary activity stages, follow-up servant (`assignedServantId`), dual parent/guardian contact details, residential area, and follow-up notes.
- **Dynamic Age & Date Parsing (`ageUtils`)**: Automatically computes exact ages from birth dates while normalizing Arabic/Persian numerals and supporting multiple date formats (`YYYY-MM-DD`, `DD/MM/YYYY`, ISO timestamps).
- **Excel / CSV Import & Export (`excelService`)**: Supports bulk importing student sheets via SheetJS (`.xlsx`, `.xls`, `.csv`) with preview validation and automatic stage-name normalization, downloading pre-formatted import templates, and exporting filtered directories to RTL `.xlsx` workbooks.
- **Annual Stage Promotion & Reorganization**: Includes batch-committed workflows to promote students to the next educational stage (`promoteAllStages`) and unassign servants back to general service (`unassignAllServantsFromClasses` / `moveServantsToGeneralDock`) at the start of a new service year.

### 4. Binary Attendance Tracking & Seasonal Events
- **Dedicated Attendance Modules**: Separate attendance workflows for Children (`ChildrenAttendanceTab`), Servants (`ServantsAttendanceTab`), and Stage Supervisors (`SupervisorsAttendanceTab`) across recurring activities (`sunday_school`, `mass`, `general_meeting`, `supervisors_meeting`).
- **Binary Status & Bulk Actions**: Strictly records `present` or `absent` statuses with per-record notes, status filtering, individual history modals, and one-click bulk mark-all / mark-absent controls.
- **Anti-Self-Attendance Guard**: Both application logic and Firestore security rules enforce `personId != recordedByUid`, preventing any logged-in user from recording their own attendance.
- **Seasonal Events (`SeasonalEventsManager`)**: Administrators can create, toggle, and delete temporary retreats, conferences, or festivals (`/seasonal_events`), which automatically appear as selectable activities in attendance tracking.
- **Reporting & Exports**: Generates monthly `.xlsx` attendance matrices with attendance percentages and formatted print/PDF reports (`PrintReportModal`).

### 5. Birthday Outreach & Communication Helpers
- **Multi-View Birthday Tracker (`BirthdayWidget`)**: Provides **Today**, **Monthly**, and **12-Month Annual** views across children, servants, and supervisors, with stage filtering, search, and automatic lookup of the responsible stage leader.
- **Phone & WhatsApp Deep-Linking (`phoneHelper`)**: Normalizes Egyptian and international phone numbers (handling Arabic numerals and country prefixes) to generate clean `tel:` and `wa.me` outreach links.

### 6. Digital Curriculum Library & Targeted Announcements
- **Categorized Library (`LibraryTab`, `BookModal`)**: Organizes service books, festival curricula (*Mahrajan*), doctrine/liturgy, and Bible study materials with stage-level visibility (`all` vs. `specific_stages`), PDF links/uploads, and client-side canvas image compression (`imageHelper`) for cover thumbnails and user avatars.
- **Targeted Announcements (`HomeTab`)**: Broadcasts church alerts, meetings, and spiritual notices scoped to all stages, general servants, or specific stages, with stage-level creation/deletion permissions.

### 7. Progressive Web App (PWA) & Adaptive UI
- **Installable & Offline-Ready**: Configured with `vite-plugin-pwa` and Workbox precaching (excluding `/api/*` routes from navigation fallback), RTL Web App Manifest, and app shortcuts for quick navigation to attendance and directories.
- **RTL Arabic Interface & Theme Support**: Built around Cairo/Tajawal typography with full right-to-left layout, mobile-optimized responsive drawers/tabs, and persistent light/dark mode (`ThemeToggle`).

---

## System Architecture & Data Security

### Architecture Overview
```text
┌──────────────────────────────────────────────────────────────────────┐
│                        React 19 + TypeScript SPA                     │
│  AppContext (Auth State, Real-Time onSnapshot Sync, RBAC, Batch Ops) │
│  Components (Directories, Binary Attendance, Library, Birthdays)     │
└───────────────┬──────────────────────────────────────┬───────────────┘
                │ Firebase SDK (Client)                │ HTTP /api/*
                ▼                                      ▼
┌───────────────────────────────┐      ┌───────────────────────────────┐
│     Firebase Platform         │      │   Express Server (server.ts)  │
│  • Firebase Auth (Email/Pass  │      │  • createApp() REST API       │
│    & Isolated Anon Sign-Up)   │      │  • Vite Middleware (Dev) /    │
│  • Cloud Firestore (Real-Time │      │    Static dist/ (Prod)        │
│    Collections + Security     │      │  • Serverless Wrapper         │
│    Rules)                     │      │    (api/index.ts)             │
└───────────────────────────────┘      │  • JSON Store (dbStore.ts)    │
                                       └───────────────────────────────┘
```

### Role-Based Access Control (RBAC)
The platform enforces a 5-tier role model across both UI route guards (`App.tsx`, `Sidebar.tsx`) and Firestore Security Rules (`firestore.rules`):

| Role Key | Scope & Capabilities |
| :--- | :--- |
| `amin_khedma_am` | **General Secretary (Protected Root)**: Full system access across all stages, user/role management, pending registration approval, stage & seasonal event management, database backup/wipe, and supervisor tracking. Protected against deletion (`isProtectedRoot: true`). |
| `amin_fasl` | **Stage Supervisor**: Manages students, servants, stage-specific library items, seasonal events, and stage announcements within assigned stage(s). |
| `mosaed_amin` | **Assistant Stage Supervisor**: Shares stage leadership capabilities for assigned stage(s), including servant attendance and student management. |
| `khadem` | **Class Servant**: Accesses Home, Library, Children Directory, and Children Attendance strictly scoped to assigned stage(s). |
| `general_dock` | **General Servant**: Accesses Home, general library resources, and assigned child workflows without stage-leadership or staff-directory privileges. |

Additional fine-grained flags (`isAdminAssistant`, `canAssignMakhdomeen`) allow controlled administrative delegation while reserving sensitive root operations (such as full database wipes or altering `amin_khedma_am`) exclusively for the General Secretary.

### Authentication, Case-Sensitive Usernames & Hashing Logic
- **Strict Case-Sensitive Username Decoupling**: Usernames allow `3–30` characters (`[a-zA-Z._]`, no spaces or digits) and are matched with strict case sensitivity (`===`). Because Firebase Auth normalizes emails to lowercase, each user is provisioned with a randomly generated internal Auth email (`crypto.randomUUID()`-based) stored as `authEmail` on their `/users/{uid}` document.
- **Zero-PII Login Alias Resolution (`/login_aliases`)**: Login identifiers (exact-cased username or normalized phone number) are resolved via a zero-PII `/login_aliases/{aliasId}` lookup document containing only the canonical `authEmail`, enabling case-sensitive username sign-in and username/phone updates without exposing `/users` to unauthenticated reads.
- **Dual-Layer Password Hashing & Sanitization**:
  - **Client Layer (`cryptoUtils.ts`)**: Passwords are hashed using salted SHA-256 (`window.crypto.subtle.digest` with a pure-JS SHA-256 fallback) for administrative verification gates (such as confirming sensitive root-account edits in `UserManagementModal`). Update payloads pass through `sanitizeFirestoreUpdatePayload` to strip plaintext passwords, masked placeholders, and immutable audit fields (`createdAt`, `ownerUid`).
  - **Server Layer (`server.ts`)**: The Express API hashes passwords with `crypto.scryptSync` (16-byte random salt, 64-byte derived key), supports constant-time verification (`crypto.timingSafeEqual`), and signs Bearer session tokens using HMAC-SHA256 (`base64url` payload + signature).
- **Non-Disruptive Admin Provisioning**: Creating accounts or resetting passwords for other users provisions credentials via a secondary Firebase Auth instance and migrates `/users/{oldUid}` references (`migrateUserAuthUidInFirestore`) without signing out the administrator.
- **Known Client-Side Limitations & Recommended Admin SDK Follow-Up**:
  - When an administrator resets another user's password via `resetUserTempPassword`, the client SDK cannot delete or update the old Firebase Auth user directly. It provisions a new Auth UID and migrates `/users/{oldUid}` and linked references (leaving the old Auth account inactive until cleaned up).
  - Migrating these operations to server-side endpoints using the **Firebase Admin SDK** is recommended in a future phase to support: (1) deleting orphaned old Auth UIDs on password reset/user deletion, (2) server-side `login_aliases` resolution, (3) server-side cleanup of any legacy `/pending_registrations` documents containing older fields, and (4) offloading inline PDF uploads to Firebase Storage.

### Firestore Database Structure & Security Rules
`firestore.rules` starts with a global default-deny catch-all (`allow read, write: if false`) and requires non-anonymous authenticated membership (`isApprovedStaff()`) for all operational collections:

- **`/users/{userId}`**: Canonical staff profiles, role assignments, and auth metadata. Protected against privilege escalation and deletion of `amin_khedma_am` / `isProtectedRoot` documents.
- **`/pending_registrations/{regId}`**: Isolated intake queue for self-registered applicants (create-only during sign-up; read/update/delete restricted strictly to `amin_khedma_am`).
- **`/makhdomeen/{makhdoomId}`**: Child/student directory records (readable/editable by approved staff; deletion restricted to `amin_fasl` or above).
- **`/attendance/{attendanceId}`**: Attendance documents keyed by `{date}_{eventType}_{personId}` enforcing `status in ['present', 'absent']` and `personId != recordedByUid`.
- **`/library/{bookId}`**: Curriculum books and PDFs; global (`all` / general) materials are restricted to `amin_khedma_am`, while stage leaders can manage stage-scoped entries.
- **`/announcements/{announcementId}`**: Service notices; global and `general_dock` announcements are restricted to `amin_khedma_am`.
- **`/stages/{stageId}`**: Dynamic Sunday School stage configurations (admin-only writes).
- **`/seasonal_events/{eventId}`**: Seasonal events and retreats.
- **`/app_meta/root_status`**: Seed-once initialization lock tracking `initialized` and `rootUid`.
- **`/login_aliases/{aliasId}`**: Zero-PII exact-case username and phone-to-`authEmail` index (`get` only, `list` disabled).

---

## Tech Stack

Extracted directly from `package.json`:

- **Frontend Core**: React (`^19.0.1`), React DOM (`^19.0.1`), TypeScript (`~5.8.2`)
- **Build Tooling & Bundling**: Vite (`^6.2.3`), `@vitejs/plugin-react` (`^5.0.4`), `esbuild` (`^0.25.0`), `tsx` (`^4.21.0`)
- **Styling & Icons**: Tailwind CSS (`^4.1.14`), `@tailwindcss/vite` (`^4.1.14`), `autoprefixer` (`^10.4.21`), `lucide-react` (`^0.546.0`)
- **PWA & Offline Support**: `vite-plugin-pwa` (`^1.3.0`)
- **Backend & Server**: Express (`^4.21.2`), `dotenv` (`^17.2.3`), Node.js `crypto` & `fs/promises`
- **Cloud Database & Auth**: Firebase (`^12.19.0` — Authentication & Cloud Firestore)
- **Spreadsheets & Reporting**: SheetJS / `xlsx` (`^0.18.5`)

---

## Local Development Setup

### Prerequisites
- **Node.js** (v20 or later recommended) and **npm** (or **bun**)
- A **Firebase project** with:
  - **Firebase Authentication** enabled (**Email/Password** and **Anonymous** sign-in providers)
  - **Cloud Firestore** database provisioned

### 1. Install Dependencies
```bash
npm install
```

### 2. Configure Environment Variables
Copy `.env.example` to `.env` in the project root and provide your local values:
```bash
cp .env.example .env
```

Variables defined in `.env.example` (plus optional server runtime settings used by `server.ts`):
- `GEMINI_API_KEY`: Placeholder key defined in `.env.example` for server-side Gemini API tooling if enabled.
- `APP_URL`: Base URL of the local or hosted application instance.
- `SESSION_SECRET` *(optional in `.env` for Express)*: Secret string (16+ characters) used to sign Express Bearer session tokens; falls back to an ephemeral runtime secret if omitted.
- `PORT` *(optional)*: HTTP port for the Express server (defaults to `3000`).

### 3. Configure Firebase Client & Security Rules
1. Provide your own Firebase project configuration in `firebase-applet-config.json` (containing your project's public Firebase Web SDK config and `firestoreDatabaseId`).
2. Deploy `firestore.rules` to your Firebase project via the Firebase CLI so all RBAC, anti-self-attendance, and isolation rules are active:
   ```bash
   firebase deploy --only firestore:rules
   ```

### 4. Run Locally
- **Frontend SPA Development Server** (port `3000`):
  ```bash
  npm run dev
  ```
- **Integrated Express + Vite Server** (port `3000`, serves `/api/*` routes alongside Vite middleware):
  ```bash
  npx tsx server.ts
  ```

### 5. Type-Checking & Production Build
- **TypeScript Verification**:
  ```bash
  npm run lint
  ```
- **Production Build** (builds Vite bundle into `dist/`, compiles `server.ts` to `server.js`, and compiles `server/dbStore.ts` to `server/dbStore.js`):
  ```bash
  npm run build
  ```
- **Preview / Start Production Server**:
  ```bash
  npm run preview
  # or
  npm start
  ```
