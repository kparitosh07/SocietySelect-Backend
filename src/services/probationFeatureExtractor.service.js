import User from "../models/user.model.js";
import Task from "../models/task.model.js";
import ExamResult from "../models/examResult.model.js";
import ExamAssignment from "../models/examAssignment.model.js";
import AttendanceSession from "../models/attendance.model.js";

const createError = (message, statusCode = 500, missingFields = []) => {
    const error = new Error(message);
    error.statusCode = statusCode;
    error.missingFields = missingFields;
    return error;
};

const percentage = (value) => Number(value.toFixed(2));

export const buildProbationFeatureVector = async (studentId) => {
    const student = await User.findById(studentId)
        .select("domain")
        .lean();

    if (!student) {
        throw createError("Student not found", 404);
    }

    if (!student.domain) {
        throw createError("Student has no assigned domain", 422);
    }

    const [
        tasks,
        examResults,
        examAssignments,
        attendanceSessions,
    ] = await Promise.all([
        Task.find({ domain: student.domain }).lean(),

        ExamResult.find({
            studentId,
            submissionStatus: "SUBMITTED",
        })
            .select("marksObtained totalMarks submittedAt createdAt")
            .lean(),

        ExamAssignment.find({ studentId })
            .select("participationStatus")
            .lean(),

        AttendanceSession.find({
            status: "CLOSED",
            "entries.student": studentId,
        })
            .select("entries")
            .lean(),
    ]);

    const missingFields = [];
    const features = {};

    if (tasks.length === 0) {
        missingFields.push("task_completion_pct");
        missingFields.push("missed_deadlines");
        missingFields.push("project_progress_pct");
    } else {
        const now = new Date();

        let completedTasks = 0;
        let missedDeadlines = 0;
        const gradedProjectScores = [];

        for (const task of tasks) {
            const submission = (task.submissions || []).find(
                (item) => String(item.student) === String(studentId)
            );

            if (submission) {
                completedTasks += 1;

                if (
                    task.deadline &&
                    submission.submittedAt &&
                    new Date(submission.submittedAt) > new Date(task.deadline)
                ) {
                    missedDeadlines += 1;
                }

                if (
                    submission.status === "GRADED" &&
                    typeof submission.marksObtained === "number" &&
                    task.maxMarks > 0
                ) {
                    gradedProjectScores.push(
                        Math.min(
                            (submission.marksObtained / task.maxMarks) * 100,
                            100
                        )
                    );
                }
            } else if (new Date(task.deadline) < now) {
                missedDeadlines += 1;
            }
        }

        features.missed_deadlines = missedDeadlines;

        features.task_completion_pct = percentage(
            (completedTasks / tasks.length) * 100
        );

        if (gradedProjectScores.length > 0) {
            const average =
                gradedProjectScores.reduce((sum, score) => sum + score, 0) /
                gradedProjectScores.length;

            features.project_progress_pct = percentage(average);
        } else {
            missingFields.push("project_progress_pct");
        }
    }

    const validExamScores = examResults
        .filter(
            (result) =>
                typeof result.marksObtained === "number" &&
                result.totalMarks > 0
        )
        .map((result) => ({
            score: (result.marksObtained / result.totalMarks) * 100,
            date: new Date(result.submittedAt || result.createdAt),
        }))
        .sort((a, b) => b.date - a.date);

    if (validExamScores.length >= 2) {
        features.evaluation_trend = percentage(
            validExamScores[0].score - validExamScores[1].score
        );
    } else {
        missingFields.push("evaluation_trend");
    }

    if (examAssignments.length > 0) {
        const appeared = examAssignments.filter(
            (assignment) => assignment.participationStatus === "APPEARED"
        ).length;

        features.participation_score = percentage(
            (appeared / examAssignments.length) * 100
        );
    } else {
        missingFields.push("participation_score");
    }

    const attendanceRecords = attendanceSessions.flatMap((session) =>
        (session.entries || []).filter(
            (entry) => String(entry.student) === String(studentId)
        )
    );

    if (attendanceRecords.length > 0) {
        const present = attendanceRecords.filter(
            (entry) => entry.status === "PRESENT"
        ).length;

        features.attendance_pct = percentage(
            (present / attendanceRecords.length) * 100
        );
    } else {
        missingFields.push("attendance_pct");
    }

    if (missingFields.length > 0) {
        throw createError(
            "Insufficient student data to generate a probation support prediction",
            422,
            missingFields
        );
    }

    return features;
};