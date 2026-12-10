
import AttendanceSession from "../models/attendance.model.js";
import User from "../models/user.model.js";
import { createAttendanceStartedNotifications } from "./notification.service.js";

const createHttpError = (statusCode, message) => {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
};

const ATTENDANCE_TIME_ZONE = "Asia/Kolkata";

const formatDateLabel = (dateObj) =>
  dateObj.toLocaleDateString("en-IN", {
    timeZone: ATTENDANCE_TIME_ZONE,
    day: "2-digit",
    month: "short",
    year: "numeric",
  });

const formatTimeLabel = (dateObj) =>
  dateObj.toLocaleTimeString("en-IN", {
    timeZone: ATTENDANCE_TIME_ZONE,
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });

const computeSummary = (entries) => {
  const total = entries.length;
  const present = entries.filter((e) => e.status === "PRESENT").length;
  const absent = entries.filter((e) => e.status === "ABSENT").length;
  const percentage = total
    ? Math.round((present / total) * 100)
    : 0;

  return { total, present, absent, percentage };
};

export const getMentorAttendanceState = async (mentorId) => {
  const [allStudents, activeSession, closedSessions] =
    await Promise.all([
      User.find({ role: "STUDENT", isActive: true })
        .select("fullName rollNo studentNumber year branch domain")
        .sort({ fullName: 1 })
        .lean(),

      AttendanceSession.findOne({ status: "OPEN" })
        .populate("startedBy", "fullName")
        .lean(),

      AttendanceSession.find({ status: "CLOSED" })
        .populate("startedBy", "fullName")
        .sort({ closedAt: -1 })
        .limit(30)
        .lean(),
    ]);

   const historyStudentIds = [
    ...new Set(
      closedSessions.flatMap((session) =>
        (session.entries || [])
          .map((entry) =>
            String(entry.student?._id || entry.student || "")
          )
          .filter(Boolean)
      )
    ),
  ];

  const historyStudents = await User.find({
    _id: { $in: historyStudentIds },
  })
    .select("fullName rollNo studentNumber")
    .lean();

  const historyStudentMap = new Map(
    historyStudents.map((student) => [
      String(student._id),
      student,
    ])
  );

  const entryMap = new Map(
    (activeSession?.entries || []).map((entry) => [
      String(entry.student),
      {
        status: entry.status,
        markedAt: entry.markedAt,
        markedBy: entry.markedBy,
      },
    ])
  );

  const students = allStudents.map((stu, idx) => {
    const attendanceEntry = entryMap.get(String(stu._id));

    return {
      id: String(stu._id),
      name: stu.fullName,
      rollNo: stu.rollNo || stu.studentNumber || String(idx + 1),
      year: stu.year || "2nd Year",
      domain: stu.domain || "",
      status: activeSession
        ? attendanceEntry?.status || "PENDING"
        : "ABSENT",
      markedAt: attendanceEntry?.markedAt || null,
      markedBy: attendanceEntry?.markedBy || null,
    };
  });

  const isOwnedByCurrentMentor = activeSession
    ? String(
      activeSession.startedBy?._id || activeSession.startedBy
    ) === String(mentorId)
    : false;

  return {
    session: activeSession
      ? {
        id: String(activeSession._id),
        isOpen: true,
        society: activeSession.society,
        date: activeSession.dateLabel,
        startTime: activeSession.startTime,
        startedBy:
          activeSession.startedBy?.fullName || "Mentor",
        isOwnedByCurrentMentor,
      }
      : {
        isOpen: false,
        date: "",
        startTime: "",
        startedBy: null,
        isOwnedByCurrentMentor: false,
      },

    students,

    
  history: closedSessions.map((s) => {
    const entries = s.entries || [];
    const summary = computeSummary(entries);

    return {
      id: String(s._id),
      society: s.society,
      date: s.dateLabel,
      startTime: s.startTime,
      endTime: s.endTime,
      conductedBy: s.startedBy?.fullName || "Mentor",

      total: summary.total,
      present: summary.present,
      absent: summary.absent,
      percentage: summary.percentage,

      records: entries.map((entry, index) => {
        const studentId = String(
          entry.student?._id || entry.student || ""
        );

        const student = historyStudentMap.get(studentId);

        return {
          id: studentId || `${s._id}-${index}`,

          name: student?.fullName || "Unknown Student",

          rollNo:
            student?.rollNo ||
            student?.studentNumber ||
            "N/A",

          status: entry.status,

          markedAt: entry.markedAt || null,

          markedBy: entry.markedBy
            ? String(entry.markedBy._id || entry.markedBy)
            : null,
        };
      }),
    };
  }),
  };
};

export const startAttendanceSession = async (
  mentorId,
  society = "SocietySelect"
) => {
  const existingOpen = await AttendanceSession.findOne({
    status: "OPEN",
  })
    .populate("startedBy", "fullName")
    .lean();

  if (existingOpen) {
    const ownerName =
      existingOpen.startedBy?.fullName || "another mentor";

    throw createHttpError(
      409,
      `An attendance session is already active (${ownerName}). Close it before starting a new one.`
    );
  }

  const allStudents = await User.find({
    role: "STUDENT",
    isActive: true,
  })
    .select("_id")
    .lean();

  const now = new Date();

  const session = await AttendanceSession.create({
    society: society?.trim() || "SocietySelect",
    startedBy: mentorId,
    status: "OPEN",
    dateLabel: formatDateLabel(now),
    startTime: formatTimeLabel(now),
    startedAt: now,

    entries: allStudents.map((stu) => ({
      student: stu._id,
      status: "PENDING",
    })),

    summary: {
      total: allStudents.length,
      present: 0,
      absent: 0,
      percentage: 0,
    },
  });

  const mentorUser = await User.findById(mentorId)
    .select("fullName")
    .lean();

  await createAttendanceStartedNotifications({
    mentorName: mentorUser?.fullName || "A mentor",
    session,
  });

  return session;
};

export const getActiveAttendanceForStudent = async (
  studentId
) => {
  const session = await AttendanceSession.findOne({
    status: "OPEN",
  })
    .populate("startedBy", "fullName")
    .lean();

  if (!session) {
    return {
      hasActiveSession: false,
      session: null,
      attendance: null,
    };
  }

  const entry = session.entries.find(
    (item) => String(item.student) === String(studentId)
  );

  if (!entry) {
    throw createHttpError(
      403,
      "You are not included in this attendance session."
    );
  }

  return {
    hasActiveSession: true,

    session: {
      id: String(session._id),
      society: session.society,
      date: session.dateLabel,
      startTime: session.startTime,
      startedAt: session.startedAt,
      startedBy:
        session.startedBy?.fullName || "Mentor",
      isOpen: true,
    },

    attendance: {
      status: entry.status,
      markedAt: entry.markedAt,
      markedBy: entry.markedBy,
    },
  };
};

export const markMyAttendanceAsPresent = async (
  sessionId,
  studentId
) => {
  const sessionExists = await AttendanceSession.findOne({
    _id: sessionId,
    status: "OPEN",
  }).select("_id");

  if (!sessionExists) {
    const existingSession = await AttendanceSession.findById(
      sessionId
    ).select("status");

    if (!existingSession) {
      throw createHttpError(
        404,
        "Attendance session not found."
      );
    }

    throw createHttpError(
      400,
      "Attendance session is already closed."
    );
  }

  const now = new Date();

  const updatedSession = await AttendanceSession.findOneAndUpdate(
    {
      _id: sessionId,
      status: "OPEN",
      entries: {
        $elemMatch: {
          student: studentId,
          status: "PENDING",
        },
      },
    },
    {
      $set: {
        "entries.$[entry].status": "PRESENT",
        "entries.$[entry].markedBy": studentId,
        "entries.$[entry].markedAt": now,
      },
    },
    {
      new: true,
      arrayFilters: [
        {
          "entry.student": studentId,
          "entry.status": "PENDING",
        },
      ],
    }
  );

  if (!updatedSession) {
    const latestSession = await AttendanceSession.findById(
      sessionId
    );

    if (!latestSession) {
      throw createHttpError(
        404,
        "Attendance session not found."
      );
    }

    if (latestSession.status !== "OPEN") {
      throw createHttpError(
        400,
        "Attendance session is already closed."
      );
    }

    const existingEntry = latestSession.entries.find(
      (entry) =>
        String(entry.student) === String(studentId)
    );

    if (!existingEntry) {
      throw createHttpError(
        403,
        "You are not included in this attendance session."
      );
    }

    if (existingEntry.status === "PRESENT") {
      throw createHttpError(
        409,
        "You have already marked your attendance."
      );
    }

    throw createHttpError(
      400,
      "Unable to mark attendance. Please try again."
    );
  }

  const summary = computeSummary(updatedSession.entries);

  await AttendanceSession.updateOne(
    {
      _id: sessionId,
      status: "OPEN",
    },
    {
      $set: { summary },
    }
  );

  return {
    sessionId: String(sessionId),
    studentId: String(studentId),
    status: "PRESENT",
    markedAt: now,
    message: "Your attendance has been marked successfully.",
    summary,
  };
};

export const markStudentAttendance = async (
  sessionId,
  mentorId,
  studentId,
  status
) => {
  if (!["PRESENT", "ABSENT"].includes(status)) {
    throw createHttpError(
      400,
      "Status must be PRESENT or ABSENT"
    );
  }

  const session = await AttendanceSession.findById(sessionId);

  if (!session) {
    throw createHttpError(
      404,
      "Attendance session not found"
    );
  }

  if (session.status !== "OPEN") {
    throw createHttpError(
      400,
      "Session is already closed"
    );
  }

  if (String(session.startedBy) !== String(mentorId)) {
    throw createHttpError(
      403,
      "Only the mentor who started this session can mark attendance"
    );
  }

  const idx = session.entries.findIndex(
    (e) => String(e.student) === String(studentId)
  );

  if (idx === -1) {
    session.entries.push({
      student: studentId,
      status,
      markedBy: mentorId,
      markedAt: new Date(),
    });
  } else {
    session.entries[idx].status = status;
    session.entries[idx].markedBy = mentorId;
    session.entries[idx].markedAt = new Date();
  }

  session.summary = computeSummary(session.entries);

  await session.save();

  return {
    sessionId: String(session._id),
    studentId: String(studentId),
    status,
    summary: session.summary,
  };
};

export const closeAttendanceSession = async (
  sessionId,
  mentorId
) => {
  const session = await AttendanceSession.findById(sessionId);

  if (!session) {
    throw createHttpError(
      404,
      "Attendance session not found"
    );
  }

  if (session.status !== "OPEN") {
    throw createHttpError(
      400,
      "Session is already closed"
    );
  }

  if (String(session.startedBy) !== String(mentorId)) {
    throw createHttpError(
      403,
      "Only the mentor who started this session can close it"
    );
  }

  const now = new Date();

  session.entries = session.entries.map((entry) => ({
    ...entry.toObject(),
    status:
      entry.status === "PRESENT" ? "PRESENT" : "ABSENT",
  }));

  session.status = "CLOSED";
  session.closedBy = mentorId;
  session.endTime = formatTimeLabel(now);
  session.closedAt = now;
  session.summary = computeSummary(session.entries);

  await session.save();

  return {
    id: String(session._id),
    society: session.society,
    date: session.dateLabel,
    startTime: session.startTime,
    endTime: session.endTime,
    ...session.summary,
  };
};

export const getStudentAttendance = async (studentId) => {
  const sessions = await AttendanceSession.find({
    status: "CLOSED",
    "entries.student": studentId,
  })
    .sort({ closedAt: -1, createdAt: -1 })
    .lean();

  const records = sessions
    .map((s) => {
      const entry = s.entries.find(
        (e) => String(e.student) === String(studentId)
      );

      if (!entry) return null;

      const refDate = s.closedAt
        ? new Date(s.closedAt)
        : new Date(s.createdAt);

      const dateParts = new Intl.DateTimeFormat("en-CA", {
        timeZone: ATTENDANCE_TIME_ZONE,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).formatToParts(refDate);

      const dateValues = Object.fromEntries(
        dateParts.map((part) => [part.type, part.value])
      );

      const isoDate =
        `${dateValues.year}-${dateValues.month}-${dateValues.day}`;

      const day = refDate.toLocaleDateString("en-IN", {
        timeZone: ATTENDANCE_TIME_ZONE,
        weekday: "long",
      });

      return {
        id: `${s._id}_${studentId}`,
        society: s.society || "SocietySelect",
        date: isoDate,
        day,
        time: s.startTime || "09:00 AM",
        status:
          entry.status === "PRESENT" ? "Present" : "Absent",
      };
    })
    .filter(Boolean);

  const total = records.length;
  const present = records.filter(
    (r) => r.status === "Present"
  ).length;
  const absent = total - present;
  const percentage = total
    ? Math.round((present / total) * 100)
    : 0;

  return {
    stats: {
      total,
      present,
      absent,
      percentage,
    },
    records,
  };
};
