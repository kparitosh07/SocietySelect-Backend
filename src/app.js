import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";

import authRoutes from "./routes/auth.route.js";

import profileRoutes from "./routes/profile.route.js";
import studentOverviewRoutes from "./routes/studentOverview.route.js";
import applicationRoutes from "./routes/application.route.js";
import taskRoutes from "./routes/task.route.js";
import mentorRoutes from "./routes/mentor.route.js";
import interviewRoutes from "./routes/interview.route.js";
import attendanceRoutes from "./routes/attendance.route.js";
import notificationRoutes from "./routes/notification.route.js";
import examRoutes, { studentExamRouter } from "./routes/exam.routes.js";
import {studentPerformanceRouter,mentorPerformanceRouter,} from "./routes/performance.route.js";
import {
  studentProbationRouter,
  mentorProbationRouter,
} from "./routes/probation.route.js";

const app = express();

app.use(cors({
  origin: ["http://localhost:5173",
      "https://bdtech-6thg.vercel.app",
      process.env.CLIENT_URL
    ].filter(Boolean),
  credentials: true
}));

app.use(express.json());
app.use(cookieParser());

app.use("/api/auth", authRoutes);
app.use("/api/profile", profileRoutes);
app.use("/api/student", studentOverviewRoutes);
app.use("/api/application", applicationRoutes);
app.use("/api/tasks", taskRoutes);
app.use("/api/mentor", mentorRoutes);
app.use("/api/interviews", interviewRoutes);
app.use("/api/attendance", attendanceRoutes);
app.use("/api/notifications", notificationRoutes);
app.use("/api/exams", examRoutes);
app.use("/api/student/exams", studentExamRouter);

app.use("/api/student/performance", studentPerformanceRouter);
app.use("/api/mentor/performance", mentorPerformanceRouter);

app.use("/api/student/probation", studentProbationRouter);
app.use("/api/mentor/probation", mentorProbationRouter);

app.get("/", (req, res) => {
  res.status(200).json({
    success: true,
    message: "Welcome to SocietySelect AI Backend"
  });
});

app.get("/api/ml/health", async (req, res) => {
  const mlServiceUrl = process.env.ML_SERVICE_URL;

  if (!mlServiceUrl) {
    return res.status(503).json({
      success: false,
      service: "SocietySelect ML",
      status: "not_configured",
      message: "ML_SERVICE_URL is not configured",
    });
  }

  try {
    const response = await fetch(
      `${mlServiceUrl.replace(/\/$/, "")}/health`,
      {
        method: "GET",
        signal: AbortSignal.timeout(
          Number(process.env.ML_SERVICE_TIMEOUT) || 15000
        ),
      }
    );

    let data;

    try {
      data = await response.json();
    } catch {
      return res.status(502).json({
        success: false,
        service: "SocietySelect ML",
        status: "invalid_response",
        message: "ML service returned invalid JSON",
      });
    }

    if (!response.ok || data.status !== "healthy") {
      return res.status(503).json({
        success: false,
        service: "SocietySelect ML",
        status: "unhealthy",
        mlResponse: data,
      });
    }

    return res.status(200).json({
      success: true,
      service: "SocietySelect ML",
      status: "healthy",
      message: "ML service is reachable",
      mlResponse: data,
    });
  } catch (error) {
    const isTimeout =
      error.name === "TimeoutError" ||
      error.name === "AbortError";

    return res.status(isTimeout ? 504 : 503).json({
      success: false,
      service: "SocietySelect ML",
      status: isTimeout ? "timeout" : "unavailable",
      message: isTimeout
        ? "ML health check timed out"
        : "Unable to connect to ML service",
    });
  }
});

app.get("/api/ml/nlp/health", async (req, res) => {
  const mlServiceUrl = process.env.NLP_ML_SERVICE_URL;

  if (!mlServiceUrl) {
    return res.status(503).json({
      success: false,
      service: "SocietySelect NLP ML",
      status: "not_configured",
      message: "NLP_ML_SERVICE_URL is not configured",
    });
  }

  try {
    const response = await fetch(
      `${mlServiceUrl.replace(/\/+$/, "")}/health`,
      {
        method: "GET",
        signal: AbortSignal.timeout(
          Number(process.env.NLP_ML_SERVICE_TIMEOUT) || 30000
        ),
      }
    );

    let data;

    try {
      data = await response.json();
    } catch {
      return res.status(502).json({
        success: false,
        service: "SocietySelect NLP ML",
        status: "invalid_response",
        message: "NLP ML service returned invalid JSON",
      });
    }

    if (!response.ok || data.status !== "healthy") {
      return res.status(503).json({
        success: false,
        service: "SocietySelect NLP ML",
        status: "unhealthy",
        mlResponse: data,
      });
    }

    return res.status(200).json({
      success: true,
      service: "SocietySelect NLP ML",
      status: "healthy",
      message: "NLP ML service is reachable",
      mlResponse: data,
    });

  } catch (error) {
    const isTimeout =
      error.name === "TimeoutError" ||
      error.name === "AbortError";

    return res.status(isTimeout ? 504 : 503).json({
      success: false,
      service: "SocietySelect NLP ML",
      status: isTimeout ? "timeout" : "unavailable",
      message: isTimeout
        ? "NLP ML health check timed out"
        : "Unable to connect to NLP ML service",
    });
  }
});

app.use((err, req, res, next) => {
  console.error("API Error:", err.message);

  res.status(err.statusCode || 500).json({
    success: false,
    message: err.message || "Internal Server Error",
    ...(err.missingFields?.length
      ? { missingFields: err.missingFields }
      : {}),
  });
});

export default app;