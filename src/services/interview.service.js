import crypto from "node:crypto";
import Application from "../models/application.model.js";
import User from "../models/user.model.js";
import Task from "../models/task.model.js";

const createServiceError = (message, statusCode = 400) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
};

const generateJitsiLink = (candidateName = "Candidate") => {
  const roomId = crypto.randomUUID();
  const slug = candidateName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
  return `https://meet.jit.si/SocietySelect-${slug || "candidate"}-${roomId}`;
};

const deriveInterviewStatus = (application) => {
  const iv = application.interview;
  if (iv?.score !== null && iv?.score !== undefined && iv?.decision) {
    return "COMPLETED";
  }
  if (iv?.scheduledAt) {
    return "SCHEDULED";
  }
  return "NOT_SCHEDULED";
};

// 1. GET /api/interviews
export const listInterviewCandidates = async (mentorId, filters = {}) => {
  const mentor = await User.findById(mentorId)
    .select("fullName domain role")
    .lean();

  if (!mentor || mentor.role !== "MENTOR") {
    throw createServiceError("Mentor account not found", 404);
  }

  // Fetch ALL active students except the mentor's own domain
  const allStudents = await User.find({
    role: "STUDENT",
    isActive: true,
  })
    .select(
      "fullName email studentNumber domain branch section rollNo year phone skills githubUsername githubUrl probationStatus"
    )
    .sort({ fullName: 1 })
    .lean();

  // Exclude mentor's own domain
  let students = allStudents;

  // Optional domain filter
  if (filters.domain) {
    const selectedDomain = filters.domain.trim().toLowerCase();

    students = students.filter(
      (student) =>
        (student.domain || "").trim().toLowerCase() === selectedDomain
    );
  }

  const studentIds = students.map((student) => student._id);

  // Fetch existing applications for these students
  const [applications, tasks] = await Promise.all([
    Application.find({
      student: { $in: studentIds },
    }).lean(),

    Task.find({
      domain: {
        $in: [...new Set(students.map((s) => s.domain).filter(Boolean))],
      },
    })
      .select("domain maxMarks submissions")
      .lean(),
  ]);

  // Map application by student ID
  const applicationMap = new Map(
    applications.map((app) => [
      String(app.student),
      app,
    ])
  );

  // Build candidate list
  let candidates = students.map((student) => {
    const studentId = String(student._id);
    const application = applicationMap.get(studentId) || null;

    const interview = application?.interview || {};

    const interviewStatus = application
      ? deriveInterviewStatus(application)
      : "NOT_SCHEDULED";

    // Calculate task average
    const studentTasks = tasks.filter(
      (task) =>
        (task.domain || "").trim().toLowerCase() ===
        (student.domain || "").trim().toLowerCase()
    );

    const gradedMarks = [];

    for (const task of studentTasks) {
      const submission = task.submissions?.find(
        (sub) =>
          String(sub.student) === studentId &&
          sub.marksObtained !== null &&
          sub.marksObtained !== undefined
      );

      if (submission) {
        gradedMarks.push(submission.marksObtained);
      }
    }

    const taskAverageScore = gradedMarks.length
      ? Math.round(
          gradedMarks.reduce((a, b) => a + b, 0) /
            gradedMarks.length
        )
      : null;

    return {
      // Existing application ID, or Student ID if no application
      applicationId: application?._id || student._id,

      studentId: student._id,

      fullName: student.fullName,
      email: student.email,
      studentNumber: student.studentNumber,

      branch: student.branch,
      section: student.section,
      rollNo: student.rollNo,
      year: student.year,

      domain: student.domain,

      societyName:
        application?.societyName ||
        "Big Data Centre of Excellence",

      stage: application?.stage || "NOT_APPLIED",

      probationStatus: student.probationStatus,

      githubUrl:
        application?.githubUrl || student.githubUrl || "",

      portfolioUrl: application?.portfolioUrl || "",
      resumeUrl: application?.resumeUrl || "",

      taskAverageScore,

      interviewStatus,
      interview,
    };
  });

  // Filter by interview status
  if (filters.status) {
    const status = filters.status
      .toUpperCase()
      .replace(/\s+/g, "_");

    if (
      ["NOT_SCHEDULED", "SCHEDULED", "COMPLETED"].includes(status)
    ) {
      candidates = candidates.filter(
        (candidate) => candidate.interviewStatus === status
      );
    }
  }

  // Search by name, email, student number, branch or roll number
  if (filters.search) {
    const q = filters.search.trim().toLowerCase();

    candidates = candidates.filter((candidate) =>
      [
        candidate.fullName,
        candidate.email,
        candidate.studentNumber,
        candidate.branch,
        candidate.rollNo,
      ].some((value) =>
        String(value || "").toLowerCase().includes(q)
      )
    );
  }

  const stats = {
    totalShortlisted: candidates.length,

    scheduled: candidates.filter(
      (c) => c.interviewStatus === "SCHEDULED"
    ).length,

    completed: candidates.filter(
      (c) => c.interviewStatus === "COMPLETED"
    ).length,

    notScheduled: candidates.filter(
      (c) => c.interviewStatus === "NOT_SCHEDULED"
    ).length,
  };

  // Available domains among eligible candidates
  const availableDomains = [
    ...new Set(students.map((s) => s.domain).filter(Boolean)),
  ];

  return {
    domains: availableDomains,
    domain: filters.domain || "ALL",
    stats,
    candidates,
  };
};

// 2. PATCH /api/interviews/:studentOrAppId/schedule
export const scheduleCandidateInterview = async (
  mentorId,
  targetId,
  payload
) => {
  const mentor = await User.findById(mentorId)
    .select("fullName domain role")
    .lean();

  if (!mentor || mentor.role !== "MENTOR") {
    throw createServiceError("Mentor account not found", 404);
  }

  // First check whether targetId is an Application ID
  let application = await Application.findById(targetId).populate(
    "student",
    "fullName email studentNumber domain role isActive"
  );

  let student;

  if (application) {
    student = application.student;
  } else {
    // Otherwise, treat targetId as Student User ID
    student = await User.findOne({
      _id: targetId,
      role: "STUDENT",
      isActive: true,
    });
  }

  if (!student) {
    throw createServiceError("Student not found", 404);
  }

  // Find or create the student's application
  if (!application) {
    try {
      application = await Application.findOneAndUpdate(
        { student: student._id },
        {
          $setOnInsert: {
            student: student._id,
            societyName: "Big Data Centre of Excellence",
            domain: student.domain,
            whyJoin: "Interview scheduled directly by mentor",
          },
        },
        {
          upsert: true,
          new: true,
          runValidators: true,
        }
      ).populate(
        "student",
        "fullName email studentNumber domain"
      );
    } catch (error) {
      if (error.code === 11000) {
        application = await Application.findOne({
          student: student._id,
        }).populate(
          "student",
          "fullName email studentNumber domain"
        );
      } else {
        throw error;
      }
    }
  }

  if (!application || !application.student) {
    throw createServiceError(
      "Unable to find or create student application",
      500
    );
  }

  // Validate date
  if (
    !payload.scheduledAt ||
    Number.isNaN(Date.parse(payload.scheduledAt))
  ) {
    throw createServiceError("Invalid interview date", 400);
  }

  const scheduledAt = new Date(payload.scheduledAt);

  if (scheduledAt <= new Date()) {
    throw createServiceError(
      "Interview date must be in the future",
      400
    );
  }

  // Validate mode
  if (!["ONLINE", "OFFLINE"].includes(payload.mode)) {
    throw createServiceError("Invalid interview mode", 400);
  }

  const meetingLink =
    payload.mode === "ONLINE"
      ? payload.meetLinkOrVenue ||
        generateJitsiLink(student.fullName)
      : payload.meetLinkOrVenue || "Offline Campus Venue";

  // Save interview
  application.stage = "INTERVIEW_SCHEDULED";

  application.interview = {
    scheduledAt,
    mode: payload.mode,
    meetLinkOrVenue: meetingLink,
    panelistName: payload.panelistName || mentor.fullName,
    instructions: payload.instructions || "",

    notificationsSent: false,
    participantsJoined: false,
    interviewConducted: false,

    interviewNotes: "",

    scores: {
      communication: null,
      technical: null,
      confidence: null,
      problemSolving: null,
    },

    score: null,
    feedback: "",
    decision: null,

    evaluatedBy: null,
    evaluatedAt: null,

    resultPublished: false,
    publishedAt: null,
  };

  await application.save();

  return application;
};

// 3. PATCH /api/interviews/:applicationId/workflow
export const updateInterviewWorkflow = async (applicationId, payload) => {
  const application = await Application.findById(applicationId);
  if (!application) {
    throw createServiceError("Application not found", 404);
  }

  if (!application.interview?.scheduledAt) {
    throw createServiceError(
      "Schedule the interview before updating workflow steps",
      400
    );
  }

  if (payload.notificationsSent !== undefined) {
    application.interview.notificationsSent = payload.notificationsSent;
  }

  if (payload.participantsJoined !== undefined) {
    if (payload.participantsJoined && !application.interview.notificationsSent) {
      throw createServiceError(
        "Mark notifications sent before confirming participants joined",
        400
      );
    }
    application.interview.participantsJoined = payload.participantsJoined;
  }

  if (payload.interviewNotes !== undefined) {
    application.interview.interviewNotes = payload.interviewNotes;
  }

  if (payload.interviewConducted !== undefined) {
    if (payload.interviewConducted && !application.interview.participantsJoined) {
      throw createServiceError(
        "Confirm both participants joined before marking interview conducted",
        400
      );
    }
    application.interview.interviewConducted = payload.interviewConducted;
  }

  await application.save();
  return application;
};

// 4. PATCH /api/interviews/:applicationId/evaluate
export const evaluateCandidateInterview = async (
  mentorId,
  applicationId,
  payload
) => {
  const application = await Application.findById(applicationId);
  if (!application) {
    throw createServiceError("Application not found", 404);
  }

  const { communication, technical, confidence, problemSolving } =
    payload.scores;

  // Average of the 4 criteria (each out of 10), scaled out of 100
  const totalScore = Math.round(
    ((communication + technical + confidence + problemSolving) / 4) * 10
  );

  application.interview.scores = {
    communication,
    technical,
    confidence,
    problemSolving,
  };
  application.interview.score = totalScore;
  application.interview.feedback = payload.feedback || "";
  if (payload.interviewNotes !== undefined) {
    application.interview.interviewNotes = payload.interviewNotes;
  }
  application.interview.interviewConducted = true;
  application.interview.decision = payload.decision;
  application.interview.evaluatedBy = mentorId;
  application.interview.evaluatedAt = new Date();
  application.interview.resultPublished = false;

  await application.save();
  return application;
};

// 5. PATCH /api/interviews/:applicationId/publish
export const publishInterviewResult = async (applicationId) => {
  const application = await Application.findById(applicationId).populate(
    "student",
    "fullName email probationStatus"
  );

  if (!application) {
    throw createServiceError("Application not found", 404);
  }

  if (
    application.interview?.score === null ||
    !application.interview?.decision
  ) {
    throw createServiceError(
      "Save the candidate's evaluation before publishing the result",
      400
    );
  }

  application.interview.resultPublished = true;
  application.interview.publishedAt = new Date();

  const decision = application.interview.decision;

  if (decision === "SHORTLISTED") {
    application.stage = "PROBATION";
    await User.findByIdAndUpdate(application.student._id, {
      $set: { probationStatus: "ON_PROBATION" },
    });
  } else if (decision === "REJECTED") {
    application.stage = "REJECTED";
    await User.findByIdAndUpdate(application.student._id, {
      $set: { probationStatus: "REJECTED" },
    });
  }

  await application.save();
  return application;
};