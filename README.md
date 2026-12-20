# Speed Math Platform

A full-stack learning platform for Bhanzu's Speed Math program. It combines a student site with **proctored online tests**, a **teacher panel** with batches and class links, **attendance tracking**, and an **admin dashboard** for managing quizzes, results and reports.

## Live Demo

| Site | Link |
|------|------|
| Student site | https://bhanzu-speedmath.onrender.com/ |
| Admin dashboard | https://bhanzu-speedmath-admin-1.onrender.com/ |

> Both sites are hosted on Render's free tier, so the first load may take a few seconds.

## Screenshots

![Student welcome screen](screenshots/student-home.png)
![Admin dashboard](screenshots/admin-dashboard.png)
![Proctoring evidence viewer](screenshots/proctoring-evidence.png)
![Teacher panel](screenshots/teacher-panel.png)

## Features

**Proctored online tests**
- Selfie and registered-photo capture, plus photos during the test
- Detection flags: different or multiple persons, no person, phone, book, earphones, second screen, camera covered or stopped
- Copy, cut, paste, right-click and shortcut blocking, and screenshot-attempt logging
- Tab and window leave tracking, with a warning first and then auto-submit
- Session takeover detection
- Evidence viewer for admins, with photos and violation logs

**Admin dashboard**
- Quiz creation by **CSV upload** (MCQ and short answer, images, flash items, timers, marks, sections and levels)
- Registrations, enrolments, live classes, attendance, games and report cards
- Excel export of results, away log and device log
- Batch and teacher management

**Teacher panel**
- Passwordless login with an e-mailed **OTP** (hashed, expiring, rate-limited) and 30-day sessions
- Batches with their own classes and class links; the join link unlocks 15 minutes before class (IST)
- Teacher remarks per class, and lesson file uploads (size limit and blocked file types)

**Attendance**
- Join window around class time, mark-present after joining, one record per student per class
- CSV export

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Frontend (student and admin) | React, Vite, Tailwind CSS, React Router |
| Authentication | Clerk (students and admins), e-mail OTP (teachers) |
| Backend | Node.js, Express |
| Database | MongoDB Atlas (Mongoose) |
| Exports | xlsx |
| Hosting | Render |

## Project Structure

```
TeCH/
├── admin/      # Admin dashboard (React + Vite)
├── frontend/   # Student site (React + Vite)
└── server/     # REST API (Node.js + Express + MongoDB)
```

## Getting Started

**Requirements:** Node.js 18+, a MongoDB Atlas database, and a Clerk application.

```bash
# 1. Clone
git clone https://github.com/sharmarahul13102002-cpu/tech-quiz.git
cd tech-quiz

# 2. Backend
cd server
npm install
# create server/.env  (see below)
npm start            # runs on port 8080

# 3. Student site
cd ../frontend
npm install
npm run dev

# 4. Admin dashboard
cd ../admin
npm install
npm run dev
```

### Environment variables

Create a `.env` file in each folder. **Never commit real values.**

**server/.env**
```
MONGODB_URI=
CLERK_SECRET_KEY=
CORS_ORIGINS=
ADMIN_EMAILS=
OTP_SECRET=
MAIL_RELAY_URL=
MAIL_RELAY_SECRET=
```

**admin/.env and frontend/.env**
```
VITE_CLERK_PUBLISHABLE_KEY=
VITE_API_URL=http://localhost:8080
```

## Author

**[Your full name]**: MCA graduate, aspiring full-stack developer
[LinkedIn link] · [Email]