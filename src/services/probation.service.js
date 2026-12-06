import User from "../models/user.model.js";
import ProbationPrediction from "../models/probationPrediction.model.js";
import { buildProbationFeatureVector } from "./probationFeatureExtractor.service.js";

const createError = (message, statusCode = 500) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
};

export const predictStudentProbation = async (studentId) => {
  const features = await buildProbationFeatureVector(studentId);

  const mlServiceUrl = process.env.ML_SERVICE_URL;
  const mlApiKey = process.env.ML_API_KEY;

  if (!mlServiceUrl || !mlApiKey) {
    throw createError(
      "ML_SERVICE_URL or ML_API_KEY is not configured",
      503
    );
  }

  let mlResponse;

  try {
    const response = await fetch(
      `${mlServiceUrl.replace(/\/$/, "")}/predict/probation-risk`,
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

    let responseData;

    try {
      responseData = JSON.parse(responseText);
    } catch {
      throw createError(
        "ML service returned an invalid response",
        502
      );
    }

    if (!response.ok) {
      if (response.status === 401) {
        throw createError("Invalid ML API key", 502);
      }

      if (response.status === 422) {
        throw createError(
          `ML input validation failed: ${JSON.stringify(responseData)}`,
          422
        );
      }

      throw createError(
        `Probation ML API error: ${JSON.stringify(responseData)}`,
        502
      );
    }

    mlResponse = responseData;
  } catch (error) {
    if (error.statusCode) {
      throw error;
    }

    if (error.name === "TimeoutError" || error.name === "AbortError") {
      throw createError("ML service request timed out", 504);
    }

    throw createError(
      "Unable to connect to the probation ML service",
      503
    );
  }

  const probability = Number(mlResponse.support_probability);

  const validRecommendations = [
    "Additional Support Recommended",
    "No Additional Support Indicated",
  ];

  if (
    !validRecommendations.includes(mlResponse.support_recommendation) ||
    !Number.isFinite(probability) ||
    probability < 0 ||
    probability > 100
  ) {
    throw createError(
      "Invalid probation prediction response received from ML service",
      502
    );
  }

  const prediction = await ProbationPrediction.create({
    studentId,
    supportRecommendation: mlResponse.support_recommendation,
    supportProbability: probability,
    notice: mlResponse.notice,
    inputFeatures: features,
    model: "LogisticRegression",
  });

  return {
    prediction,
    features,
  };
};

export const getStudentProbationHistory = async (studentId) => {
  return ProbationPrediction.find({ studentId })
    .sort({ createdAt: -1 })
    .limit(20)
    .lean();
};

export const getMentorProbationPredictions = async (mentorId) => {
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

  return ProbationPrediction.find({
    studentId: { $in: studentIds },
  })
    .populate(
      "studentId",
      "fullName email studentNumber domain probationStatus"
    )
    .sort({ createdAt: -1 })
    .limit(100)
    .lean();
};