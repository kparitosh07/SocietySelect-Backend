import User from "../models/user.model.js";
import Application from "../models/application.model.js";
import Task from "../models/task.model.js";
import ExamResult from "../models/examResult.model.js";

const extractGithubUsername = (username, ...urls) => {
  if (username && username.trim()) {
    return username.trim().replace(/^@/, "");
  }

  for (const value of urls) {
    if (!value) continue;

    const match = value.match(
      /github\.com\/([A-Za-z0-9-]+)(?:\/|$|\?)/i
    );

    if (match?.[1]) return match[1];
  }

  return null;
};

const fetchGithubCount = async (endpoint, headers) => {
  const response = await fetch(endpoint, {
    method: "GET",
    headers,
    signal: AbortSignal.timeout(10000),
  });

  if (!response.ok) {
    const message = await response.text();

    const error = new Error(
      `GitHub API failed (${response.status}): ${message}`
    );

    error.statusCode = 502;
    throw error;
  }

  const data = await response.json();

  if (!Number.isInteger(data.total_count)) {
    const error = new Error(
      "Invalid count received from GitHub API"
    );
    error.statusCode = 502;
    throw error;
  }

  return data.total_count;
};

const getGithubMetrics = async ({
  githubUsername,
  userGithubUrl,
  appGithubUrl,
}) => {
  const username = extractGithubUsername(
    githubUsername,
    userGithubUrl,
    appGithubUrl
  );

  if (!username) {
    return {
      github_commits: null,
      github_prs_merged: null,
      github_issues_resolved: null,
    };
  }

  const headers = {
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "SocietySelect-Backend",
    ...(process.env.GITHUB_TOKEN
      ? {
          Authorization: `Bearer ${process.env.GITHUB_TOKEN}`,
        }
      : {}),
  };

  const searchUrl = "https://api.github.com/search";

  const queries = [
    `author:${username}`,
    `author:${username} is:pr is:merged`,
    `author:${username} is:issue is:closed`,
  ];

  const [commits, mergedPRs, resolvedIssues] =
    await Promise.all(
      queries.map((query, index) => {
        const endpoint =
          index === 0
            ? `${searchUrl}/commits?q=${encodeURIComponent(query)}`
            : `${searchUrl}/issues?q=${encodeURIComponent(query)}`;

        return fetchGithubCount(endpoint, headers);
      })
    );

  return {
    github_commits: commits,
    github_prs_merged: mergedPRs,
    github_issues_resolved: resolvedIssues,
  };
};

const getExamScore = async (studentId) => {
  const results = await ExamResult.find({
    studentId,
    submissionStatus: "SUBMITTED",
  })
    .select("marksObtained totalMarks")
    .lean();

  if (!results.length) return null;

  const scores = results
    .filter(
      (result) =>
        typeof result.marksObtained === "number" &&
        result.totalMarks > 0
    )
    .map(
      (result) =>
        Math.min(
          (result.marksObtained / result.totalMarks) * 100,
          100
        )
    );

  if (!scores.length) return null;

  const average =
    scores.reduce((sum, score) => sum + score, 0) /
    scores.length;

  return Number(average.toFixed(2));
};

const getInterviewScore = (application) => {
  const interview = application?.interview;

  if (!interview) return null;

  if (typeof interview.score === "number") {
    return interview.score;
  }

  const scores = interview.scores;

  if (!scores) return null;

  const parts = [
    scores.communication,
    scores.technical,
    scores.confidence,
    scores.problemSolving,
  ];

  if (
    parts.every(
      (value) => typeof value === "number"
    )
  ) {
    const total = parts.reduce(
      (sum, value) => sum + value,
      0
    );

    return Number(((total / 40) * 100).toFixed(2));
  }

  return null;
};

const getTaskMetrics = async (studentId, domain) => {
  if (!domain) {
    return {
      task_completion_pct: null,
      project_score: null,
      code_review_score: null,
    };
  }

  const tasks = await Task.find({ domain })
    .select("maxMarks submissions")
    .lean();

  if (!tasks.length) {
    return {
      task_completion_pct: null,
      project_score: null,
      code_review_score: null,
    };
  }

  let completedCount = 0;
  const gradedScores = [];

  for (const task of tasks) {
    const submission = task.submissions.find(
      (entry) =>
        entry.student?.toString() === studentId.toString()
    );

    if (!submission) continue;

    if (
      submission.status === "SUBMITTED" ||
      submission.status === "GRADED"
    ) {
      completedCount++;
    }

    if (
      submission.status === "GRADED" &&
      typeof submission.marksObtained === "number" &&
      task.maxMarks > 0
    ) {
      const percentage = Math.min(
        (submission.marksObtained / task.maxMarks) * 100,
        100
      );

      gradedScores.push(percentage);
    }
  }

  const taskCompletion = Number(
    ((completedCount / tasks.length) * 100).toFixed(2)
  );

  const averageGradedScore =
    gradedScores.length > 0
      ? Number(
          (
            gradedScores.reduce(
              (sum, score) => sum + score,
              0
            ) / gradedScores.length
          ).toFixed(2)
        )
      : null;

  return {
    task_completion_pct: taskCompletion,
    project_score: averageGradedScore,

    code_review_score: averageGradedScore,
  };
};

export const buildStudentFeatureVector = async (
  studentId,
  overrides = {}
) => {
  const [student, application] = await Promise.all([
    User.findById(studentId).lean(),
    Application.findOne({
      student: studentId,
    }).lean(),
  ]);

  if (!student || student.role !== "STUDENT") {
    const error = new Error("Student not found");
    error.statusCode = 404;
    throw error;
  }

  const domain = student.domain || application?.domain;

  const [
    taskMetrics,
    githubMetrics,
    examScore,
  ] = await Promise.all([
    getTaskMetrics(studentId, domain),

    getGithubMetrics({
      githubUsername: student.githubUsername,
      userGithubUrl: student.githubUrl,
      appGithubUrl: application?.githubUrl,
    }),

    getExamScore(studentId),
  ]);

  const features = {
    exam_score: overrides.exam_score ?? examScore,

    interview_score:
      overrides.interview_score ??
      getInterviewScore(application),

    project_score:
      overrides.project_score ??
      taskMetrics.project_score,

    task_completion_pct:
      overrides.task_completion_pct ??
      taskMetrics.task_completion_pct,

    github_commits:
      overrides.github_commits ??
      githubMetrics.github_commits,

    github_prs_merged:
      overrides.github_prs_merged ??
      githubMetrics.github_prs_merged,

    github_issues_resolved:
      overrides.github_issues_resolved ??
      githubMetrics.github_issues_resolved,

    code_review_score:
      overrides.code_review_score ??
      taskMetrics.code_review_score,
  };

  const scoreFields = [
    "exam_score",
    "interview_score",
    "project_score",
    "task_completion_pct",
    "code_review_score",
  ];

  const countFields = [
    "github_commits",
    "github_prs_merged",
    "github_issues_resolved",
  ];

  const missingFields = Object.entries(features)
    .filter(
      ([key, value]) =>
        typeof value !== "number" ||
        !Number.isFinite(value) ||
        value < 0 ||
        (scoreFields.includes(key) && value > 100) ||
        (countFields.includes(key) && !Number.isInteger(value))
    )
    .map(([key]) => key);

  if (missingFields.length > 0) {
    const error = new Error(
      `Cannot generate prediction. Missing or invalid features: ${missingFields.join(", ")}`
    );

    error.statusCode = 422;
    error.missingFields = missingFields;

    throw error;
  }

  return features;
};