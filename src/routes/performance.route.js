import { Router } from "express";

import {
    predictPerformance,
    getPerformanceHistory,
    getMentorPredictions,
} from "../controllers/performance.controller.js";

import { verifyToken } from "../middleware/auth.middleware.js";
import { requireRole } from "../middleware/role.middleware.js";

export const studentPerformanceRouter = Router();

export const mentorPerformanceRouter = Router();

studentPerformanceRouter.use(
    verifyToken,
    requireRole("STUDENT")
);

studentPerformanceRouter.post(
    "/predict",
    predictPerformance
);

studentPerformanceRouter.get(
    "/history",
    getPerformanceHistory
);

mentorPerformanceRouter.use(
    verifyToken,
    requireRole("MENTOR")
);

mentorPerformanceRouter.get(
    "/predictions",
    getMentorPredictions
);
