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
      exam_score: {
        type: Number,
        required: true,
        min: 0,
        max: 100,
      },

      interview_score: {
        type: Number,
        required: true,
        min: 0,
        max: 100,
      },

      project_score: {
        type: Number,
        required: true,
        min: 0,
        max: 100,
      },

      task_completion_pct: {
        type: Number,
        required: true,
        min: 0,
        max: 100,
      },

      github_commits: {
        type: Number,
        required: true,
        min: 0,
      },

      github_prs_merged: {
        type: Number,
        required: true,
        min: 0,
      },

      github_issues_resolved: {
        type: Number,
        required: true,
        min: 0,
      },

      code_review_score: {
        type: Number,
        required: true,
        min: 0,
        max: 100,
      },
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