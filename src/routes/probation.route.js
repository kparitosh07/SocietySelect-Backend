import { Router } from "express";

import {
  predictProbation,
  getProbationHistory,
  getMentorProbationPredictions,
} from "../controllers/probation.controller.js";

import { verifyToken } from "../middleware/auth.middleware.js";
import { requireRole } from "../middleware/role.middleware.js";

export const studentProbationRouter = Router();
export const mentorProbationRouter = Router();

studentProbationRouter.use(
  verifyToken,
  requireRole("STUDENT")
);

studentProbationRouter.post(
  "/predict",
  predictProbation
);

studentProbationRouter.get(
  "/history",
  getProbationHistory
);

mentorProbationRouter.use(
  verifyToken,
  requireRole("MENTOR")
);

mentorProbationRouter.get(
  "/predictions",
  getMentorProbationPredictions
);