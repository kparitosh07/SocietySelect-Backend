
import mongoose from "mongoose";

const performancePredictionSchema = new mongoose.Schema(
  {
    studentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },

    predictedPerformanceScore: {
      type: Number,
      required: true,
      min: 0,
      max: 100,
    },

    inputFeatures: {
      exam_score: { type: Number, required: true },
      interview_score: { type: Number, required: true },
      project_score: { type: Number, required: true },
      task_completion: { type: Number, required: true },
      github_activity_score: { type: Number, required: true },
    },

    model: {
      type: String,
      default: "RandomForestRegressor",
    },
  },
  {
    timestamps: true,
  }
);

performancePredictionSchema.index({
  studentId: 1,
  createdAt: -1,
});

const PerformancePrediction = mongoose.model(
  "PerformancePrediction",
  performancePredictionSchema
);

export default PerformancePrediction;
