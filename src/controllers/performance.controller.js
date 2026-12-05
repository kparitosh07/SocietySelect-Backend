import * as performanceService from "../services/performance.service.js";

export const predictPerformance = async (req, res, next) => {
  try {
    const result =
      await performanceService.predictStudentPerformance(
        req.user.id
      );

    return res.status(200).json({
      success: true,
      message: "Performance prediction generated successfully",

      data: {
        predicted_performance_score:
          result.prediction.predictedPerformanceScore,

        model: result.prediction.model,

        features: result.features,

        predictionId: result.prediction._id,

        createdAt: result.prediction.createdAt,
      },
    });

  } catch (error) {
    next(error);
  }
};

export const getPerformanceHistory = async (req, res, next) => {
  try {
    const history =
      await performanceService.getStudentPerformanceHistory(
        req.user.id
      );

    return res.status(200).json({
      success: true,
      count: history.length,
      data: history,
    });

  } catch (error) {
    next(error);
  }
};

export const getMentorPredictions = async (req, res, next) => {
  try {
    const predictions =
      await performanceService.getMentorPerformancePredictions(
        req.user.id
      );

    return res.status(200).json({
      success: true,
      count: predictions.length,
      data: predictions,
    });

  } catch (error) {
    next(error);
  }
};
