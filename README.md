# 🗺️ SafarSetu (सफ़रसेतु) — Smart City Transit Tracking & Passenger Safety System

[![React Native](https://img.shields.io/badge/React_Native-0.74+-61DAFB?logo=react&logoColor=black&style=for-the-badge)](https://reactnative.dev/)
[![Expo SDK](https://img.shields.io/badge/Expo_SDK-51+-000020?logo=expo&logoColor=white&style=for-the-badge)](https://expo.dev/)
[![Supabase](https://img.shields.io/badge/Supabase-Backend-3ECF8E?logo=supabase&logoColor=white&style=for-the-badge)](https://supabase.com/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-Database-4169E1?logo=postgresql&logoColor=white&style=for-the-badge)](https://www.postgresql.org/)
[![License](https://img.shields.io/badge/License-MIT-green.svg?style=for-the-badge)](LICENSE)

**SafarSetu** (सफ़रसेतु — meaning *Bridge of Travel*) is a complete, production-grade intelligent transportation web/mobile application built using **React Native (Expo)** and **Supabase (PostgreSQL + Real-time)**. 

Designed for academic project submission, developer onboarding, and production showcase, SafarSetu solves two of the most critical challenges in public urban transportation: **unreliable scheduling** and **passenger safety**. Through highly optimized geometric math (Heron's Formula route-snapping) and reactive WebSockets, SafarSetu delivers real-time bus telemetry, millisecond-accurate ETA predictions, and a comprehensive, audit-ready bus driver performance & behavioral compliance system.

---

## 📖 Table of Contents
1. [Project Overview](#-project-overview)
2. [Technology Stack](#-technology-stack)
3. [Key Architectural Features](#-key-architectural-features)
4. [System Architecture & Flows](#-system-architecture--flows)
5. [Database Schema & Models](#-database-schema--models)
6. [Repository Structure](#-repository-structure)
7. [Installation & Setup](#-installation--setup)
8. [API & Service Layer Reference](#-api--service-layer-reference)
9. [User & Administrator Workflows](#-user--administrator-workflows)
10. [Security & Robustness Features](#-security--robustness-features)
11. [IoT GPS Tracking Hardware (ESP32)](#-iot-gps-tracking-hardware-esp32)
12. [Troubleshooting & Debugging](#-troubleshooting--debugging)
13. [Future Enhancements Roadmap](#-future-enhancements-roadmap)
14. [License & Submission Metadata](#-license--submission-metadata)

---

## 🌟 Project Overview

Urban transit riders struggle with waiting at stops without knowing where their bus actually is, while transit administrators lack quantitative, passenger-driven safety audits of driver behavior.

**SafarSetu** bridges this gap:
* **For Passengers:** A stunning glassmorphic UI displaying all active buses live on the map. Passengers can search routes, look up nearest stops with an integrated smart distance widget, buy mobile tickets/passes with instant high-quality QR generation, track their bus's real-time ETA via specialized timeline updates, and review driver safety metrics.
* **For Drivers & Administrators:** The system keeps driver rating cards and real-time safety scores based on active traveler feedback, incorporating behavior audit logs (overspeeding, sudden braking, rash driving, politeness, and cleanliness).

---

## 🛠️ Technology Stack

| Layer | Technology | Purpose |
|---|---|---|
| **Frontend Framework** | **React Native (v0.81.5)** & **Expo (SDK 54)** | Native cross-platform performance (Android/iOS/Web) |
| **Styling & UI Engine** | **Vanilla React Native StyleSheet & Linear Gradients** | Modern premium design tokens (deep royal blue `#1E3A8A` and saffron orange `#F97316`), spring animations, and shadows |
| **Navigation** | **React Navigation (v7.0)** | Nested Bottom Tab Bar, stacked navigators, and deep-linking support (`safarsetu://`) |
| **Backend & Auth** | **Supabase (PostgreSQL BaaS)** | Complete serverless backend, REST API engine, and PostgreSQL schema constraints |
| **Real-time Sync** | **Supabase Realtime WebSockets** | Real-time vehicle telemetry sync on PostgreSQL `INSERT`/`UPDATE` broadcasts |
| **State Management** | **React Context API** | Unified contexts for `Auth`, `Tickets`, and `UserPreferences` |
| **Location & Maps** | **Expo Location** & **Geolocation APIs** | High-accuracy hardware GPS capture and distance calculations |
| **Security & Utilities** | **AsyncStorage** & **PKCE Flow** | High-security persistent local session caching and OAuth state integrity |
| **Visual Assets** | **React Native SVG** & **Expo Vector Icons** | Scale-independent iconography and dynamically rendered SVG QR Codes |

---

## 🧠 Key Architectural Features

### 1. Route-Snapping Segment Engine (Geometric Projections)
Rather than simple bounding boxes or linear distance approximations, SafarSetu uses **Heron's Formula** to snap live-moving buses to their actual path segments. 

The application evaluates the coordinates of the vehicle $P(x_p, y_p)$ relative to sequential stop vertices $A(x_a, y_a)$ and $B(x_b, y_b)$:
1. Calculates distances $d(P, A)$, $d(P, B)$, and segment length $d(A, B)$ using high-precision **Haversine Trigonometry** to account for Earth's curvature.
2. Applies Heron's Semi-Perimeter formula: $s = \frac{d(P,A) + d(P,B) + d(A,B)}{2}$.
3. Computes triangle area: $Area = \sqrt{s(s - d(P,A))(s - d(P,B))(s - d(A,B))}$.
4. Obtains perpendicular distance (height/altitude): $Distance_{line} = \frac{2 \times Area}{d(A,B)}$.
5. Checks for obtuse vector projections using the Law of Cosines to handle vehicles that have moved beyond stops, snapping them to the nearest stop vertex instead.

```js
// locationUtils.js - Snapping vehicle to route path segments
const area = Math.sqrt(Math.max(0, s * (s - dPA) * (s - dPB) * (s - dAB)));
let distToLine = dAB > 0 ? (2 * area) / dAB : dPA;

// Obtuse triangle boundary checks
if (dPA2 > dPB2 + dAB2) { distToLine = dPB; pastB = true; } 
else if (dPB2 > dPA2 + dAB2) { distToLine = dPA; beforeA = true; }
```

### 2. Live Dynamic ETA Projection System
SafarSetu implements a dual-mode ETA predictor:
* **Active Speed Smoothing (Weighted Moving Average):** Ignores raw noise from traffic stops (clamping moving speeds between a city-bus range of $12\text{ km/h}$ to $60\text{ km/h}$) and uses a $70\%$ historical weighting factor to prevent flickering ETAs:
  $$\text{Effective Speed} = (0.7 \times \text{Previous Speed}) + (0.3 \times \text{Current Clamped Speed})$$
* **Dwell Time & Deceleration Penalty Tracking:** Accumulates dwell penalties at stops:
  * Rest speeds $< 3\text{ km/h}$ trigger an active penalty timer.
  * Over 45 seconds adds a $+0.8\text{ min}$ penalty, scaling up linearly past 2 minutes to dynamically adjust stop arrival times.
* **Hybrid Prediction Model:** Blends direct live telemetry metrics ($60\%$) with historical stop-to-stop average schedule runtimes ($40\%$) to produce robust arrival timelines.

### 3. Integrated Passenger Safety & Behavioral Audit Engine
Unlike simple star ratings, travelers audit specific safety behaviors:
* **Compliance Flags:** Travelers toggle checkboxes for *Smooth Driving*, *Rash Driving*, *Sudden Braking*, *Overspeeding*, *Polite Behavior*, and *Clean Bus*.
* **24-Hour Review-Lock Window:** Reviews can only be edited or deleted within 24 hours of submission. Once $24\text{ hours}$ pass, the database constraints prevent user modification, securing an immutable history for transport authority audits.
* **Live Mathematical Safety Recalculation:** Submitting a review triggers database triggers that recalculate the driver's safety score (ranging from $50\%$ to $100\%$, deducting points for rash driving and overspeeding complaints).

---

## 📊 System Architecture & Flows

### 1. System Architecture Diagram

```mermaid
graph TD
    %% Frontend Subsystem
    subgraph Client ["📱 SafarSetu Native App (React Native + Expo)"]
        UI["🎨 Presentation Layer (Welcome, Map, Routes, Profile, Booking)"]
        Context["🔑 State Contexts (AuthContext, TicketContext, UserPreferences)"]
        Utils["📐 Utility Engines (Heron's Snapping, Smooth ETA, Driver Scoring)"]
        Geo["📍 Expo Geolocation API"]
    end

    %% Network / API Subsystem
    subgraph Network ["🌐 API & Socket Subspace"]
        WS["⚡ WebSockets (Supabase Realtime Channel)"]
        REST["🔌 REST APIs (Supabase client.js)"]
    end

    %% Database & BaaS Subsystem
    subgraph Backend ["⚡ Supabase Backend (PostgreSQL)"]
        AuthService["🔒 GoTrue Auth Service (PKCE/Google OAuth)"]
        DB["🗄️ PostgreSQL Database Engine"]
        RLS["🛡️ Row-Level Security Rules"]
        Trigger["⚙️ Recalculation Triggers & RPCs"]
    end

    %% Connections
    UI --> Context
    Context --> Utils
    Geo --> Utils
    Context --> REST
    UI --> WS
    WS --> DB
    REST --> AuthService
    REST --> RLS
    RLS --> DB
    DB --> Trigger
    Trigger --> DB
```

### 2. Passenger Journey Data Flow

```mermaid
sequenceDiagram
    autonumber
    actor Passenger as Passenger (App Client)
    participant Auth as AuthContext / Supabase Auth
    participant DB as PostgreSQL Database
    participant Stream as Realtime Channel (WebSockets)
    participant Gateway as Payment Sandbox
    
    Passenger->>Auth: SignInWithEmail (Email, Password)
    Auth->>DB: Verify Credentials
    DB-->>Auth: Return User Session Profile
    Auth-->>Passenger: Render Logged-In App Home
    
    Passenger->>Passenger: Query location & search nearest route stops
    Passenger->>Stream: Subscribe to vehicle_locations channel
    Stream-->>Passenger: Broadcast real-time bus telemetry updates (Speed, Lat, Lng)
    Passenger->>Passenger: Run Heron's Snapping & smooth ETA calculations
    
    Passenger->>Passenger: Select ticket type & quantity
    Passenger->>Gateway: Trigger checkout (Razorpay simulated)
    Gateway-->>Passenger: Return transaction ID
    Passenger->>DB: createBooking (Passenger ID, Trip ID, Payment ID)
    DB-->>Passenger: Ticket Generated (High-Quality QR Code)
    
    Passenger->>Passenger: Board bus & complete journey
    Passenger->>DB: createDriverReview (Trip ID, Rating, Safety flags)
    DB->>DB: Recalculate driver_rating_stats & safety_score
    DB-->>Passenger: Update driver performance indicators instantly
```

---

## 🗄️ Database Schema & Models

SafarSetu relies on a relational schema in PostgreSQL designed with integrity constraints, foreign key cascades, and check constraints to prevent bad telemetry data.

```
                  +-----------------------+
                  |     public.profiles   |
                  +-----------------------+
                  | PK  id (uuid)         | <--------+
                  |     name (text)       |          |
                  |     phone (text)      |          |
                  |     email (text, unique)         |
                  |     role (user_role)  |          |
                  +-----------------------+          |
                              ^                      |
                              |                      |
            +-----------------+                      |
            |                 |                      |
+-----------------------+ +-----------------------+  |
|   public.admin_users  | |    public.vehicles    |  |
+-----------------------+ +-----------------------+  |
| PK  user_id (uuid, FK)| | PK  id (uuid)         |  |
+-----------------------+ |     vehicle_number    |  |
                          |     capacity (int)    |  |
                          | FK  driver_id (uuid) -+  |
                          | FK  current_route_id -+  |
                          +-----------------------+  |
                              ^         ^         |  |
                              |         |         |  |
+-----------------------+     |         |         |  |
|     public.routes     |     |         |         |  |
+-----------------------+     |         |         |  |
| PK  id (uuid)         | <---+         |         |  |
|     route_name (text) |               |         |  |
|     start_loc (text)  |               |         |  |
|     end_loc (text)    |               |         |  |
|     distance_km (num) |               |         |  |
+-----------------------+               |         |  |
      ^                                 |         |  |
      |                                 |         |  |
+-----+-----------------+               |         |  |
|   public.route_stops  |               |         |  |
+-----------------------+               |         |  |
| PK  id (uuid)         |               |         |  |
| FK  route_id (uuid)   |               |         |  |
| FK  stop_id (uuid) ---+--+            |         |  |
|     stop_order (int)  |  |            |         |  |
+-----------------------+  |            |         |  |
                           v            |         |  |
+-----------------------+  |            |         |  |
|      public.stops     |  |            |         |  |
+-----------------------+  |            |         |  |
| PK  id (uuid)         | <+            |         |  |
|     stop_name (text)  |               |         |  |
|     latitude (num)    |               |         |  |
|     longitude (num)   |               |         |  |
+-----------------------+               |         |  |
                                        |         |  |
+-----------------------+               |         |  |
|      public.trips     |               |         |  |
+-----------------------+               |         |  |
| PK  id (uuid)         |               |         |  |
| FK  vehicle_id(uuid) -+---------------+         |  |
| FK  route_id (uuid)  ---------------------------+  |
| FK  driver_id (uuid) ------------------------------+
|     status (status)   |
+-----------------------+
```

### Table Definitions & Constraints

#### 1. `public.profiles`
Represents users, including both passengers and drivers.
* `id` (`uuid`, Primary Key, Defaults to auth user uuid)
* `name` (`text`, Defaults to 'Traveller')
* `phone` (`text`, nullable)
* `email` (`text`, unique)
* `role` (`user_role` enum: `'passenger' | 'driver' | 'admin'`, defaults to `'passenger'`)

#### 2. `public.vehicles`
Specific buses registered in the system.
* `id` (`uuid`, Primary Key)
* `vehicle_number` (`text`, unique, e.g. `MH-12-PQ-9876`)
* `capacity` (`integer`, check constraint $> 0$)
* `driver_id` (`uuid`, FK to `profiles(id)`)
* `vehicle_type` (`vehicle_type` enum, defaults to `'bus'`)
* `current_route_id` (`uuid`, FK to `routes(id)`)

#### 3. `public.routes`
Master transit paths.
* `id` (`uuid`, Primary Key)
* `route_name` (`text`, e.g., `Route 102`)
* `start_location` (`text`)
* `end_location` (`text`)
* `distance_km` (`numeric`)
* `route_type` (`route_type` enum, defaults to `'General'`)

#### 4. `public.stops`
Individual geographical bus stops.
* `id` (`uuid`, Primary Key)
* `stop_name` (`text`)
* `latitude` (`numeric`)
* `longitude` (`numeric`)

#### 5. `public.route_stops`
Intermediate associative table mapping stops to routes.
* `id` (`uuid`, Primary Key)
* `route_id` (`uuid`, FK to `routes(id)`)
* `stop_id` (`uuid`, FK to `stops(id)`)
* `stop_order` (`integer` - defines the linear stop index)
* `distance_from_prev_km` (`numeric`)
* `avg_travel_time_minutes` (`numeric`)

#### 6. `public.trips`
Scheduled runs of a vehicle on a specific route.
* `id` (`uuid`, Primary Key)
* `vehicle_id` (`uuid`, FK to `vehicles(id)`)
* `route_id` (`uuid`, FK to `routes(id)`)
* `driver_id` (`uuid`, FK to `profiles(id)`)
* `start_time` / `end_time` (`timestamp with time zone`)
* `status` (`trip_status` enum: `'scheduled' | 'running' | 'completed' | 'cancelled'`)
* `direction` (`text`, defaults to `'onward'`, check constraint `direction = 'onward' OR 'backward'`)

#### 7. `public.vehicle_locations`
Real-time active telemetry feed table.
* `id` (`uuid`, Primary Key)
* `vehicle_id` (`uuid`, unique, FK to `vehicles(id)`)
* `latitude` (`numeric`)
* `longitude` (`numeric`)
* `speed` (`numeric`, speed in km/h)
* `heading` (`numeric`, direction in degrees)
* `recorded_at` (`timestamp with time zone`)

#### 8. `public.driver_reviews`
Immutable traveler safety audits.
* `id` (`uuid`, Primary Key)
* `driver_id` (`uuid`, FK to `profiles(id)`)
* `user_id` (`uuid`, FK to `profiles(id)`)
* `trip_id` (`uuid`, FK to `trips(id)`)
* `vehicle_id` (`uuid`, FK to `vehicles(id)`)
* `rating` (`integer`, check constraint $1 \le \text{rating} \le 5$)
* `review_text` (`text`)
* Boolean flags: `smooth_driving`, `rash_driving`, `sudden_braking`, `overspeeding`, `polite_behavior`, `clean_bus`
* `is_deleted` / `is_flagged` (`boolean`, defaults to `false`)

#### 9. `public.driver_rating_stats`
Aggregated driver compliance scores.
* `driver_id` (`uuid`, Primary Key, FK to `profiles(id)`)
* `average_rating` (`numeric`, defaults to 0)
* `total_reviews` (`integer`, defaults to 0)
* Counters for all compliance metrics (`smooth_driving_count`, etc.)
* `safety_score` (`numeric`, defaults to 100)

---

## 📁 Repository Structure

```
SafarSetu-main/
├── .easignore                  # Configurations excluded from EAS builds
├── .gitignore                  # Git excluded folders (node_modules, .expo, etc.)
├── App.js                      # Root Entry Point, registers Context Providers and Root Navigator
├── app.json                    # Expo project configuration, bundle IDs, and permission requests
├── assets/                     # Application branding, splash icons, and images
├── components/                 # Reusable Presentation Components
│   ├── GradientButton.js       # Premium glassmorphic linear gradient pressable button
│   ├── LoadingSpinner.js       # Dynamic full-screen loader with brand micro-animations
│   ├── NearestStopWidget.js    # Collapsible widget finding closest stop, computing live bus ETA
│   ├── RouteCard.js            # Displays route details, map color badges, and total stops
│   ├── SafarSetuLogo.js        # Dynamic SVG logo container for brand identity
│   └── TicketCard.js           # Visual QR ticket rendering item with usage state indicators
├── constants/
│   └── theme.js                # Core design tokens, color palette, custom shadows, and spacing sizes
├── context/                    # Shared State Context Managers
│   ├── AuthContext.js          # PKCE token validation, user profile mapping, and OAuth listeners
│   ├── TicketContext.js        # Manages purchased passes and handles Supabase bookings integration
│   └── UserPreferencesContext.js # Localized settings, language context (EN/HI/MR), and UI preferences
├── docx/
│   └── schema.sql              # Clean reference representation of the PostgreSQL schema
├── eas.json                    # Build profiles for development client, preview APKs, and production
├── index.js                    # Core registerRootComponent binder for bundler environments
├── metro.config.js             # Bypasses CommonJS exports conflicts for react-native-svg
├── navigation/
│   ├── AppNavigator.js         # Core Bottom Tabs (Routes, LiveMap, Tickets, Profile Stack)
│   └── AuthNavigator.js        # Authentication sequence stack (Welcome, Login, OTP screens)
├── package.json                # Project dependencies, versions, and build scripts
├── screens/                    # Flow-separated high-fidelity screens
│   ├── auth/                   # Identity Gateway Screen Controllers
│   │   ├── LoginScreen.js      # Password & OTP credential entry sheets
│   │   ├── OTPScreen.js        # Validates email OTP verification codes
│   │   └── WelcomeScreen.js    # Splash welcome screen with brand gradients
│   ├── map/
│   │   └── LiveMapScreen.js    # Custom real-time tracking interface showing bus markers
│   ├── payment/                # Ticketing & Sandbox Checkout Screens
│   │   ├── BuyMobileTicketScreen.js # Passenger booking selection (Single, Return, Passes)
│   │   ├── PaymentHistoryScreen.js  # Receipts and invoice history details
│   │   └── PaymentScreen.js    # Simulated Razorpay payment processor
│   ├── profile/                # Settings & Auditing Screens
│   │   ├── AboutScreen.js      # Transit agency details and application licenses
│   │   ├── HelpSupportScreen.js# In-app help desk with FAQs
│   │   ├── MyReviewsScreen.js  # Review manager with 24h weighted lock-editing controls
│   │   ├── NotificationInboxScreen.js # Push system notifications log
│   │   ├── ProfileScreen.js    # Personal settings and language toggles
│   │   └── SavedRoutesScreen.js# Fast-access bookmarked bus routes
│   └── routes/                 # Navigation & Vehicle Detail Screens
│       ├── BusDetailScreen.js  # Detailed bus information with interactive live timeline
│       ├── RouteDetailScreen.js# Stop indexes list and active running vehicles
│       ├── RouteMapScreen.js   # Route-specific maps rendering path lines
│       └── RoutesScreen.js     # Master search list filtering categorized routes
├── services/                   # Integration Service Connectors
│   ├── supabaseClient.js       # Supabase instance config with AsyncStorage persistence
│   └── supabaseService.js      # Master API adapter with real-time channel subscriptions
├── test-supabase.js            # Node script validating client connectivity
└── utils/                      # Algorithmic Utilities
    ├── driverUtils.js          # Computes driver safety badges and ratings
    └── locationUtils.js        # Haversine distance, Heron's route snapping, and effective speed smoothing
```

---

## 🚀 Installation & Setup

Follow these steps to run a local instance of the SafarSetu client application.

### Prerequisites
* **Node.js** (v18.x or above recommended)
* **npm** (v9.x or above) or **yarn**
* **Expo Go** app installed on your physical test device (available on Google Play Store & iOS App Store), or an Android/iOS emulator configured on your computer.

### Step 1: Clone the Repository
```bash
git clone https://github.com/Anshulbhau/Safar-Setu.git
cd Safar-Setu
```

### Step 2: Install Dependencies
SafarSetu uses Expo SDK 54, React Native 0.81.5, and React 19. Install verified library versions using npm:
```bash
npm install
```

### Step 3: Configure Environment Variables
To connect SafarSetu to your own Supabase instance, create a `.env` file in the root directory:
```env
EXPO_PUBLIC_SUPABASE_URL=https://your-project-id.supabase.co
EXPO_PUBLIC_SUPABASE_ANON_KEY=your-supabase-anon-public-key
```
Then update the `services/supabaseClient.js` file to load environment parameters:
```js
// services/supabaseClient.js
import { createClient } from '@supabase/supabase-js';
import AsyncStorage from '@react-native-async-storage/async-storage';

const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL || 'https://rpqeavqoidtwfxzmdplb.supabase.co';
const SUPABASE_ANON_KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || 'eyJhbG...';

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    storage: AsyncStorage,
    persistSession: true,
    autoRefreshToken: true,
    flowType: 'pkce',
  },
});
```

### Step 4: Setup the PostgreSQL Database
Log in to your **Supabase Dashboard**, open the **SQL Editor**, paste the SQL commands from `docx/schema.sql`, and execute. This will create the required tables, relations, constraints, and audit statistics entities.

### Step 5: Start the Development Server
Run the local Metro packager:
```bash
npm run start
```
This command starts Expo. Scan the QR code displayed in the terminal with your device:
* **Android:** Use the camera or the QR scanner inside the Expo Go app.
* **iOS:** Open the native iOS Camera app and scan the QR code to prompt open in Expo Go.

---

## 🔌 API & Service Layer Reference

All backend network transactions are consolidated inside `services/supabaseService.js` to separate business logic from the UI presentation layer.

### 🔑 Authentication Service Layer
* `authSignInWithPassword(email, password)`: Logs in returning user, caches the session in local storage, and initializes profile mapping.
* `authSignUpWithPassword(email, password, name)`: Signs up a new passenger. Handles both auto-login and mandatory email verification flow.
* `authSignInWithOtp(email)`: Initiates passwordless OTP authentication.
* `authVerifyOtp(email, token)`: Validates OTP token, signs in user, and links identity to user profile.
* `authSignInWithGoogle(redirectTo)`: Prepares custom PKCE redirect URLs for OAuth login flow.
* `supabaseSignOut()`: Tears down cached local sessions and logs user out.

### 🗺️ Route & Telemetry Service Layer
* `getRoutes()`: Queries active routes, sorts them by logical indexes, and builds custom nested arrays of related stop sequences.
* `getRouteById(routeId)`: Pulls complete specifications, locations, and stop details for a single route.
* `getLiveVehicleLocations()`: Live database fetch querying `vehicle_locations` table. Falls back to offline tracking if live states fail.
* `getRouteVehicles(routeId)`: Fetches all active buses operating on a specific route.
* `subscribeToVehicleLocations(vehicleIds, onUpdate)`: Opens a highly-optimized WebSocket connection via Supabase Channels, streaming location updates only for the specified array of active vehicles:
  ```js
  // services/supabaseService.js
  export const subscribeToVehicleLocations = (vehicleIds, onUpdate) => {
    if (!vehicleIds || vehicleIds.length === 0) return null;
    return supabase
      .channel('public:vehicle_locations')
      .on('postgres_changes', { 
        event: 'UPDATE', 
        schema: 'public', 
        table: 'vehicle_locations', 
        filter: `vehicle_id=in.(${vehicleIds.join(',')})` 
      }, payload => onUpdate(payload.new))
      .subscribe();
  };
  ```
* `subscribeToAllVehicleLocations(onUpdate)`: Universal WebSocket listener broadcast channel.

### 🛡️ Driver Auditing & Compliance Service Layer
* `getDriverReviews(driverId)`: Fetches historical comments and behavioral ratings for a specific driver.
* `createDriverReview(reviewData)`: Writes a new passenger audit rating and behavioral flags to the database.
* `updateDriverReview(reviewId, reviewData)`: Edits an existing review if it is within the 24-hour lock window.
* `deleteDriverReview(reviewId)`: Sets review `is_deleted = true` in accordance with data retention standards.
* `getMyReviews(userId)`: Returns all historical reviews filed by the logged-in passenger.

---

## 👥 User & Administrator Workflows

### 🧑 Passenger (User) Workflow
1. **Welcome & Authentication:** A passenger launches the app, registers an account, or enters credentials in `LoginScreen`.
2. **Dashboard Overview:** Displays nearest bus stops and current distance using integrated location widgets (`NearestStopWidget`).
3. **Route Inquiry:** Passenger searches for routes (e.g. "Route 102"). Tapping details shows the stop order list, fares, and active running vehicles.
4. **Interactive Tracking:** The passenger views the live map, where buses slide dynamically across stops using snapped paths.
5. **Mobile Booking & Payments:** Passenger chooses their travel options (e.g. Single Ride, Return, or Passes) and completes a simulated transaction, generating a dynamic QR ticket code.
6. **Safety Auditing:** After completing the trip, the passenger rates the driver's driving safety, flagging abrupt brakes or sudden overspeeding.

### 👮 Administrator Workflow
1. **Device Registry & Bus Enrolment:** Administrators use the database interface to add new vehicle IDs, plate numbers, and passenger capacities.
2. **Route Design:** Define route sequences by creating `routes` records and mapping `stops` in the correct order via the `route_stops` table.
3. **Driver Assignment:** Assign licensed drivers to specific vehicles (`vehicles.driver_id`).
4. **Behavior Compliance Monitoring:** Administrators monitor driver performance using automated safety scorecards. If sudden braking or overspeeding complaints exceed acceptable levels, the driver's safety badge drops, flagging the driver for administrative training.

---

## 🔒 Security & Robustness Features

* **PKCE Flow Integration:** Implements **Proof Key for Code Exchange (PKCE)** inside Expo deep linking, protecting OAuth authentication flows from authorization code interception attacks.
* **Database Row-Level Security (RLS):** Supabase PostgreSQL schemas enforce strict security rules. Passkeys and user profiles can only be written or edited by their verified owners.
* **Weighted Review Verification System:** Database validation rules prevent edits or deletions to reviews once $24\text{ hours}$ have elapsed, protecting driver records from systemic tampering.
* **Graceful Location Telemetry Fallback:** If high-frequency GPS updates are interrupted, the geometric engine switches to dead reckoning tracking based on last known speed and heading coordinates.

---

## 🛰️ IoT GPS Tracking Hardware (ESP32)

### 🔄 Admin Trip Management & Live Tracking Workflow
1. **Trip Initialization:** The transit administrator starts a scheduled trip from the **SafarSetu Admin Portal**. This transitions the trip record status to `'running'` in the Supabase database.
2. **GPS Broadcast Activation:** Once the trip status is set to `'running'`, the physical hardware tracking device (an **ESP32 microprocessor** paired with a **Neo-6M GPS module**) mounted on the vehicle starts broadcasting active geolocation telemetry to the Supabase Edge Function endpoint (`update-location`).
3. **Real-time Map Synchronization:** The passenger's mobile application subscribes to these database updates using **Supabase Realtime WebSockets** channels. As the hardware GPS unit broadcasts new coordinates, the vehicle's position moves dynamically in real time on the interactive passenger map.

### 💻 Hardware Tracker Firmware (ESP32 C++ Sketch)
Below is the C++ code written for the ESP32 platform using the **TinyGPS++** library to parse NMEA sentences and transmit GPS updates periodically to the Supabase Edge Function:

```cpp
#include <WiFi.h>
#include <HTTPClient.h>
#include <TinyGPS++.h>
#include <HardwareSerial.h>

// ======================
// WiFi Credentials
// ======================
const char* ssid = "ENTER-YOUR-SSID";
const char* password = "ENTER PASSWORD";

// ======================
// Supabase Edge Function
// ======================
const char* serverURL =
  "https://rpqeavqoidtwfxzmdplb.supabase.co/functions/v1/update-location";

// NOTE: The VEHICLE_ID is retrieved from your Supabase 'vehicles' table record
const char* VEHICLE_ID =
  "997d05b5-0a0b-4e88-8a99-000354a8763d";

const char* API_SECRET =
  "gps_safarsetu_x9k2m7p4q1";

// ======================
// GPS
// ======================
TinyGPSPlus gps;
HardwareSerial gpsSerial(1);

// ======================
// Timing
// ======================
unsigned long lastSent = 0;
const unsigned long INTERVAL = 2000;

// ======================
// WiFi Reconnect
// ======================
unsigned long lastWifiCheck = 0;
const unsigned long WIFI_CHECK_INTERVAL = 5000;

// ======================
// Previous Coordinates
// ======================
float lastLat = 0;
float lastLng = 0;
bool hasPreviousLocation = false;

// ======================
// Setup
// ======================
void setup() {

  Serial.begin(115200);

  // GPS RX, TX
  gpsSerial.begin(9600, SERIAL_8N1, 16, 17);

  connectWiFi();

  Serial.println("GPS Tracking Started");
}

// ======================
// Main Loop
// ======================
void loop() {

  // Continuously parse GPS
  while (gpsSerial.available()) {
    gps.encode(gpsSerial.read());
  }

  // Reconnect WiFi if needed
  if (millis() - lastWifiCheck >= WIFI_CHECK_INTERVAL) {

    lastWifiCheck = millis();

    if (WiFi.status() != WL_CONNECTED) {

      Serial.println("WiFi disconnected. Reconnecting...");
      connectWiFi();
    }
  }

  // Process valid GPS updates
  if (
    gps.location.isValid() &&
    gps.location.isUpdated()
  ) {

    float lat = gps.location.lat();
    float lng = gps.location.lng();
    float speed = gps.speed.kmph();
    float heading = gps.course.deg();

    int satellites = gps.satellites.value();
    float hdop = gps.hdop.hdop();

    Serial.println("--------------------------------");
    Serial.println("Latitude: " + String(lat, 6));
    Serial.println("Longitude: " + String(lng, 6));
    Serial.println("Speed: " + String(speed));
    Serial.println("Heading: " + String(heading));
    Serial.println("Satellites: " + String(satellites));
    Serial.println("HDOP: " + String(hdop));
    Serial.println("Age: " + String(gps.location.age()));

    // ======================
    // GPS Quality Filtering
    // ======================
    bool gpsQualityGood =
      satellites >= 4 &&
      hdop > 0 &&
      hdop < 3 &&
      gps.location.age() < 3000;

    if (!gpsQualityGood) {

      Serial.println("Poor GPS quality. Skipping upload.");
      delay(10);
      return;
    }

    // ======================
    // Jump Protection
    // ======================
    if (hasPreviousLocation) {

      double distance =
        TinyGPSPlus::distanceBetween(
          lastLat,
          lastLng,
          lat,
          lng
        );

      // Reject impossible jump > 2km
      if (distance > 2000) {

        Serial.println("GPS jump detected!");
        Serial.println("Distance: " + String(distance));

        delay(10);
        return;
      }
    }

    // ======================
    // Send Every 2 sec
    // ======================
    if (millis() - lastSent >= INTERVAL) {

      sendLocation(
        lat,
        lng,
        speed,
        heading
      );

      lastLat = lat;
      lastLng = lng;
      hasPreviousLocation = true;

      lastSent = millis();
    }
  }

  delay(10);
}

// ======================
// WiFi Connect
// ======================
void connectWiFi() {

  WiFi.begin(ssid, password);

  Serial.print("Connecting to WiFi");

  unsigned long startAttempt = millis();

  while (
    WiFi.status() != WL_CONNECTED &&
    millis() - startAttempt < 10000
  ) {

    delay(500);
    Serial.print(".");
  }

  if (WiFi.status() == WL_CONNECTED) {

    Serial.println("\nWiFi connected!");
    Serial.println(WiFi.localIP());

  } else {

    Serial.println("\nWiFi connection failed");
  }
}

// ======================
// Send GPS Data
// ======================
void sendLocation(
  float lat,
  float lng,
  float speed,
  float heading
) {

  if (WiFi.status() != WL_CONNECTED) {

    Serial.println("No WiFi. Upload skipped.");
    return;
  }

  HTTPClient http;

  http.begin(serverURL);

  http.addHeader("Content-Type", "application/json");
  http.addHeader("x-api-secret", API_SECRET);

  // Reduced timeout
  http.setTimeout(3000);

  // ======================
  // JSON Payload
  // ======================
  String payload = "{";

  payload += "\"vehicle_id\":\"" + String(VEHICLE_ID) + "\",";
  payload += "\"latitude\":" + String(lat, 6) + ",";
  payload += "\"longitude\":" + String(lng, 6) + ",";
  payload += "\"speed\":" + String(speed, 1) + ",";
  payload += "\"heading\":" + String(heading, 1);

  payload += "}";

  Serial.println("Sending Location...");
  Serial.println(payload);

  int responseCode = http.POST(payload);

  Serial.println("Response Code: " + String(responseCode));

  if (responseCode > 0) {

    String response = http.getString();

    Serial.println("Response:");
    Serial.println(response);

  } else {

    Serial.println("HTTP Request Failed");
  }

  http.end();
}
```

### 🔍 Code Walkthrough & Telemetry Filtering
* **WiFi Reconnect Routine (`connectWiFi` & `loop` checks):** Ensures the microprocessor handles spotty cellular/outdoor networks by checking connection status every 5 seconds, triggering a non-blocking reconnect if the link drops.
* **Supabase REST Edge Function Integration (`sendLocation`):** Uses an HTTP POST request to securely transmit JSON payloads. To authenticate the hardware request, it passes a custom `x-api-secret` header matching the Supabase Edge Function requirements, formatting high-precision coordinate values to 6 decimal places.
* **Precision Filtering & Quality Control:**
  * **Satellite Count & HDOP checks:** Telemetry is only pushed to the database if the module has locked onto at least 4 satellites and the Horizontal Dilution of Precision (HDOP) is below 3.0.
  * **GPS Data Age check:** Rejects updates older than 3 seconds to avoid sending stale telemetry.
* **Jump Protection (Telemetry De-noising):** Computes the **Haversine distance** between the last successfully transmitted coordinates and the newly read coordinates. If the calculated jump is greater than $2\text{ km}$, it classifies the anomaly as a GPS signal reflection/drift and rejects the transmission, ensuring the passenger map does not show "teleporting" vehicles.

---

## 🔍 Troubleshooting & Debugging

Here are solutions to common developer configuration and building issues:

### 1. CommonJS Export Resolution Failures
**Issue:** `react-native-svg` depends on `css-tree`, which relies exclusively on ESM `exports` syntax, causing Metro CommonJS bundling crashes.
**Resolution:** Metro package exports resolution is explicitly disabled inside `metro.config.js`:
```js
// metro.config.js
config.resolver.unstable_enablePackageExports = false;
```

### 2. Deep Linking / OAuth Redirect Fails
**Issue:** When initiating Google/GitHub OAuth, the app opens the browser but fails to return the user to the app upon successful login.
**Resolution:** Ensure that the bundle identifier scheme matched inside `app.json` is set to `safarsetu`. When running on physical devices, configure redirect URLs to point directly to `safarsetu://auth/callback`.

### 3. Geolocation Access Denied
**Issue:** The app loads but cannot locate the user or show the nearest bus stop.
**Resolution:** Check application permission manifests. On Android, `ACCESS_FINE_LOCATION` must be approved. When using emulators, verify that simulated coordinate coordinates are actively being broadcast.

---

## 🔮 Future Enhancements Roadmap

* **📈 Predictive AI Route Optimization:** Integrate machine learning classifiers to predict bus travel times based on historical peak traffic congestion intervals.
* **🔊 Voice-Activated Localized Alerts:** Implement multilingual audio announcements for next-stop arrivals, enhancing accessibility for visually impaired travelers.
* **🎫 Multi-Modal Transit Support:** Extend the booking engine to support metro lines, auto-rickshaw links, and intermediate walking connections.

---

## 📄 License & Submission Metadata

### MIT License
Copyright (c) 2026 Anshulbhau. All rights reserved.

### Project Submission Metadata
* **Project Name:** SafarSetu Smart Transit System
* **Academic Year:** 2026
* **Scope:** Cross-Platform Mobile Applications / Smart City Architectures
* **Primary Developer:** Anshulbhau , Shivam Pandoh , Gokul Kangotra , Abhinandan
* **Supabase Instance Host:** `https://rpqeavqoidtwfxzmdplb.supabase.co`

---

### 🤝 Acknowledgements
Special thanks to the open-source community, the React Native Expo core maintainers, and the developers behind the Supabase Real-time database engine, whose robust tools made this intelligent urban transit application possible. 

*Designed with ❤️ for a smarter, safer, and connected journey.*
