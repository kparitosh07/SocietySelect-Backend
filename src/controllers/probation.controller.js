import * as probationService from "../services/probation.service.js";

export const predictProbation = async (req, res, next) => {
    try {
        const result = await probationService.predictStudentProbation(
            req.user.id
        );

        return res.status(200).json({
            success: true,
            message: "Probation support prediction generated successfully",
            data: {
                support_recommendation:
                    result.prediction.supportRecommendation,

                support_probability:
                    result.prediction.supportProbability,

                notice: result.prediction.notice,

                features: result.features,

                predictionId: result.prediction._id,

                createdAt: result.prediction.createdAt,
            },
        });
    } catch (error) {
        next(error);
    }
};

export const getProbationHistory = async (req, res, next) => {
    try {
        const history =
            await probationService.getStudentProbationHistory(req.user.id);

        return res.status(200).json({
            success: true,
            count: history.length,
            data: history,
        });
    } catch (error) {
        next(error);
    }
};

export const getMentorProbationPredictions = async (req, res, next) => {
    try {
        const predictions =
            await probationService.getMentorProbationPredictions(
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