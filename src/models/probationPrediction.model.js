import mongoose from "mongoose";

const probationPredictionSchema = new mongoose.Schema(
  {
    studentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },

    supportRecommendation: {
      type: String,
      enum: [
        "Additional Support Recommended",
        "No Additional Support Indicated",
      ],
      required: true,
    },

    supportProbability: {
      type: Number,
      required: true,
      min: 0,
      max: 100,
    },

    notice: {
      type: String,
      default:
        "Experimental support indicator only; not an automated decision.",
    },

    inputFeatures: {
      missed_deadlines: { type: Number, required: true },
      task_completion_pct: { type: Number, required: true },
      project_progress_pct: { type: Number, required: true },
      evaluation_trend: { type: Number, required: true },
      participation_score: { type: Number, required: true },
      attendance_pct: { type: Number, required: true },
    },

    model: {
      type: String,
      default: "LogisticRegression",
    },
  },
  {
    timestamps: true,
  }
);

probationPredictionSchema.index({
  studentId: 1,
  createdAt: -1,
});

export default mongoose.model(
  "ProbationPrediction",
  probationPredictionSchema
);