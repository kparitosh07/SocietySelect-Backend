import User from "../models/user.model.js";
import PerformancePrediction from "../models/performancePrediction.model.js";
import { buildStudentFeatureVector } from "./featureExtractor.service.js";

const createError = (message, statusCode = 500) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
};

export const predictStudentPerformance = async (studentId) => {
  const features = await buildStudentFeatureVector(studentId);

  const mlServiceUrl = process.env.ML_SERVICE_URL;

  if (!mlServiceUrl) {
    throw createError("ML_SERVICE_URL is not configured", 503);
  }

  let mlResponse;

  try {
    const response = await fetch(
      `${mlServiceUrl.replace(/\/$/, "")}/predict/performance`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(features),
        signal: AbortSignal.timeout(
          Number(process.env.ML_SERVICE_TIMEOUT) || 10000
        ),
      }
    );

    if (!response.ok) {
      const errorText = await response.text();

      throw createError(
        `ML API returned an error: ${errorText}`,
        502
      );
    }

    mlResponse = await response.json();

  } catch (error) {
    if (error.statusCode) {
      throw error;
    }

    throw createError(
      "Unable to connect to the ML prediction service",
      503
    );
  }

  const predictedScore = Number(
    mlResponse.predicted_performance_score
  );

  if (
    mlResponse.status !== "success" ||
    !Number.isFinite(predictedScore) ||
    predictedScore < 0 ||
    predictedScore > 100
  ) {
    throw createError(
      "Invalid response received from ML service",
      502
    );
  }

  const prediction = await PerformancePrediction.create({
    studentId,
    predictedPerformanceScore: predictedScore,
    inputFeatures: features,
    model: mlResponse.model || "RandomForestRegressor",
  });

  return {
    prediction,
    features,
  };
};

export const getStudentPerformanceHistory = async (studentId) => {
  const history = await PerformancePrediction.find({ studentId })
    .sort({ createdAt: -1 })
    .limit(20)
    .lean();

  return history;
};

export const getMentorPerformancePredictions = async (mentorId) => {
  const mentor = await User.findById(mentorId)
    .select("role domain")
    .lean();

  if (!mentor || mentor.role !== "MENTOR") {
    throw createError("Mentor account not found", 404);
  }

  if (!mentor.domain) {
    throw createError("No domain assigned to this mentor", 403);
  }

  const students = await User.find({
    role: "STUDENT",
    domain: mentor.domain,
  })
    .select("_id")
    .lean();

  const studentIds = students.map((student) => student._id);

  const predictions = await PerformancePrediction.find({
    studentId: { $in: studentIds },
  })
    .populate(
      "studentId",
      "fullName email studentNumber domain"
    )
    .sort({ createdAt: -1 })
    .limit(100)
    .lean();

  return predictions.map((item) => ({
    predictionId: item._id,
    student: item.studentId,
    predictedPerformanceScore:
      item.predictedPerformanceScore,
    model: item.model,
    inputFeatures: item.inputFeatures,
    createdAt: item.createdAt,
  }));
};