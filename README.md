# Speed Math Platform

A full-stack platform for Bhanzu's Speed Math program: a **proctored online test**, an **admin dashboard** for running the program, and an **Express API** behind both.

The public website lives in a separate repository: [speed-math-website](https://github.com/sharmarahul13102002-cpu/speed-math-website).

## Live Demo

| App | Link |
|-----|------|
| Student website | https://bhanzu-speedmath.onrender.com/ |
| Proctored test app | https://bhanzu-speedmath-quiz.onrender.com/ |
| Admin dashboard | https://bhanzu-speedmath-admin-1.onrender.com/ |

> The apps are hosted on Render's free tier, so the first load may take a few seconds.

## How It Fits Together

The **Take the test** button on the student website opens the proctored test app. Results, rankings and reports then appear in the admin dashboard, and the API stores everything in MongoDB.

## Screenshots

### Admin dashboard
![Admin panel](screenshots/admin-panel.png)
![Dashboard](screenshots/admin-dashboard.png)

### Enrollments
![Enrollments](screenshots/admin-enrollments.png)

### Live classes
![Live classes](screenshots/admin-live-classes.png)

### Report cards
![Report card](screenshots/admin-report-card.png)

### Games
![Games](screenshots/admin-games.png)

> Student names, e-mails and phone numbers are hidden in these screenshots.

## Features

### Proctored test app (`frontend`)
- Camera check before the test starts
- Face detection in the browser using MediaPipe, which flags when more than one person is in the frame
- Fullscreen is requested during the test
- Tab switches and window changes are logged and sent to the server
- Camera snapshots are captured during the test and uploaded as individual images; raw camera and audio streams are not uploaded
- E-mail OTP sign-in

### Admin dashboard (`admin`)
- Quiz creation
- Enrollment test data with rankings
- Sending test links by e-mail
- Enrollments
- Live classes
- Attendance
- Report cards
- Games panel and leaderboard data
- Pilot responses
- Teacher and batch management

### API (`server`)
- REST API built with Express
- MongoDB for data storage
- Routes for tests, proctoring, enrollments, enrollment e-mails, games and leaderboard, pilot responses and teacher accounts

## Work in Progress

- A separate teacher panel is built but not live yet.

## Tech Stack

| Layer | Technology |
|-------|------------|
| Test app and admin | React, Vite |
| API | Node.js, Express |
| Database | MongoDB |
| Authentication | Clerk, e-mail OTP |
| E-mail | Brevo, mail relay |
| Proctoring images | Cloudinary |
| Face detection | MediaPipe Tasks Vision |
| Hosting | Render |

## Project Structure

```
TeCH/
├── admin/       # Admin dashboard (React + Vite)
├── frontend/    # Proctored test app (React + Vite)
├── server/      # Express API
└── screenshots/
```

## Getting Started

Requires Node.js and a MongoDB database.

### 1. API
```bash
cd server
npm install
npm run dev      # or: npm start
```

### 2. Test app
```bash
cd frontend
npm install
npm run dev
```

### 3. Admin dashboard
```bash
cd admin
npm install
npm run dev
```

For production builds, run `npm run build` in `frontend` or `admin`.

## Environment Variables

Create a `.env` file in each folder. Never commit it.

**server/.env**
```env
PORT=
MONGO_URI=
CORS_ORIGINS=
QUIZ_SITE_URL=
ADMIN_PANEL_URL=
SPEED_MATH_SITE_URL=
ADMIN_EMAILS=
OTP_SECRET=
CLERK_WEBHOOK_SECRET=
BREVO_API_KEY=
MAIL_FROM_EMAIL=
MAIL_FROM_NAME=
MAIL_REPLY_TO=
MAIL_RELAY_URL=
MAIL_RELAY_SECRET=
CLOUDINARY_CLOUD_NAME=
CLOUDINARY_API_KEY=
CLOUDINARY_API_SECRET=
GAMES_FREE_PLAYS=
DEMO_PAID_EMAILS=
OTP_LOG_CODE=
```

**frontend/.env** and **admin/.env**
```env
VITE_API_URL=
VITE_CLERK_PUBLISHABLE_KEY=
VITE_TEACHER_URL=
VITE_ALLOW_RETAKE=
```

## Author

**Rahul Sharma**: MCA graduate, aspiring full-stack developer
[LinkedIn](https://www.linkedin.com/in/rahul1310) · sharma.rahul13102002@gmail.com