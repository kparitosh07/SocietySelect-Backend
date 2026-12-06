import User from "../models/user.model.js";
import PerformancePrediction from "../models/performancePrediction.model.js";
import {buildStudentFeatureVector,} from "./featureExtractor.service.js";

const createError = (message, statusCode = 500) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
};

export const predictStudentPerformance = async (studentId) => {
  const features = await buildStudentFeatureVector(studentId);

  const mlServiceUrl = process.env.ML_SERVICE_URL;
  const mlApiKey = process.env.ML_API_KEY;

  if (!mlServiceUrl) {
    throw createError(
      "ML_SERVICE_URL is not configured",
      503
    );
  }

  if (!mlApiKey) {
    throw createError(
      "ML_API_KEY is not configured",
      503
    );
  }

  let mlResponse;

  try {
    const response = await fetch(
      `${mlServiceUrl.replace(/\/$/, "")}/predict/performance`,
      {
        method: "POST",

        headers: {
          "Content-Type": "application/json",
          "X-API-Key": mlApiKey,
        },

        body: JSON.stringify(features),

        signal: AbortSignal.timeout(
          Number(process.env.ML_SERVICE_TIMEOUT) || 15000
        ),
      }
    );

    const responseText = await response.text();

    try {
      mlResponse = JSON.parse(responseText);
    } catch {
      throw createError(
        "ML service returned an invalid JSON response",
        502
      );
    }

    if (!response.ok) {
      const detail =
        mlResponse.detail ||
        mlResponse.message ||
        "Unknown ML service error";

      if (response.status === 401) {
        throw createError(
          "ML authentication failed. Check ML_API_KEY.",
          502
        );
      }

      if (response.status === 422) {
        throw createError(
          `ML rejected the input features: ${JSON.stringify(detail)}`,
          422
        );
      }

      throw createError(
        `ML API error: ${JSON.stringify(detail)}`,
        502
      );
    }
  } catch (error) {
    if (error.statusCode) {
      throw error;
    }

    if (error.name === "TimeoutError" ||
        error.name === "AbortError") {
      throw createError(
        "ML prediction service request timed out",
        504
      );
    }

    console.error("ML service connection error:", error.message);

    throw createError(
      "Unable to connect to the ML prediction service",
      503
    );
  }

  const predictedScore = Number(
    mlResponse.predicted_performance_score
  );

  if (
    !Number.isFinite(predictedScore) ||
    predictedScore < 0 ||
    predictedScore > 100
  ) {
    throw createError(
      "Invalid prediction score received from ML service",
      502
    );
  }

  const prediction = await PerformancePrediction.create({
    studentId,

    predictedPerformanceScore: predictedScore,

    inputFeatures: features,

    model: "RandomForestRegressor",
  });

  return {
    prediction,
    features,
  };
};

export const getStudentPerformanceHistory = async (studentId) => {
  return await PerformancePrediction.find({
    studentId,
  })
    .sort({ createdAt: -1 })
    .limit(20)
    .lean();
};

export const getMentorPerformancePredictions = async (mentorId) => {
  const mentor = await User.findById(mentorId)
    .select("role domain")
    .lean();

  if (!mentor || mentor.role !== "MENTOR") {
    throw createError(
      "Mentor account not found",
      404
    );
  }

  if (!mentor.domain) {
    throw createError(
      "No domain assigned to this mentor",
      403
    );
  }

  const students = await User.find({
    role: "STUDENT",
    domain: mentor.domain,
  })
    .select("_id")
    .lean();

  const studentIds = students.map(
    (student) => student._id
  );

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
    predictedPerformanceScore:item.predictedPerformanceScore,
    model: item.model,
    inputFeatures: item.inputFeatures,
    createdAt: item.createdAt,
  }));
};