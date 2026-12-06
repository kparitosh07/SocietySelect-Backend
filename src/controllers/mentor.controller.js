import * as mentorService from "../services/mentor.service.js";
import { getCandidateRecommendations } from "../services/mentor.service.js";

export const getDashboard = async (req, res) => {
  try {
    const data = await mentorService.getMentorDashboardData(req.user.id);
    return res.status(200).json({ success: true, ...data });
  } catch (error) {
    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.message,
    });
  }
};

export const getStudents = async (req, res) => {
  try {
    const { search, status } = req.query;
    const data = await mentorService.getAssignedStudents(req.user.id, {
      search,
      probationStatus: status,
    });
    return res.status(200).json({ success: true, ...data });
  } catch (error) {
    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.message,
    });
  }
};

export const getStudentById = async (req, res) => {
  try {
    const data = await mentorService.getStudentDetailForMentor(
      req.user.id,
      req.params.studentId
    );
    return res.status(200).json({ success: true, ...data });
  } catch (error) {
    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.message,
    });
  }
};

export const updateStudentStatus = async (req, res) => {
  try {
    const student = await mentorService.updateStudentProbationStatus(
      req.user.id,
      req.params.studentId,
      req.body.probationStatus
    );
    return res.status(200).json({
      success: true,
      message: "Student probation status updated successfully",
      student,
    });
  } catch (error) {
    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.message,
    });
  }
};

export const createTask = async (req, res) => {
  try {
    const task = await mentorService.createDomainTask(req.user.id, req.body);
    return res.status(201).json({
      success: true,
      message: "Task created and assigned to domain successfully",
      task,
    });
  } catch (error) {
    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.message,
    });
  }
};

export const listDomainTasks = async (req, res) => {
  try {
    const data = await mentorService.listDomainTasksWithSubmissions(req.user.id);
    return res.status(200).json({ success: true, ...data });
  } catch (error) {
    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.message,
    });
  }
};

export const gradeSubmission = async (req, res) => {
  try {
    const submission = await mentorService.gradeStudentSubmission(
      req.user.id,
      req.params.taskId,
      req.params.studentId,
      req.body
    );
    return res.status(200).json({
      success: true,
      message: "Submission reviewed successfully",
      submission,
    });
  } catch (error) {
    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.message,
    });
  }
};

export const getRecommendations = async (req, res) => {
  try {
    const { society, top_k } = req.body;

    if (!society || typeof society !== "string") {
      return res.status(400).json({
        success: false,
        message: "Please provide a valid society name",
      });
    }

    const topK = top_k === undefined ? 10 : Number(top_k);

    if (
      !Number.isInteger(topK) ||
      topK < 1 ||
      topK > 100
    ) {
      return res.status(400).json({
        success: false,
        message: "top_k must be an integer between 1 and 100",
      });
    }

    const data = await getCandidateRecommendations(
      req.user.id,
      {
        society,
        topK,
      }
    );

    return res.status(200).json({
      success: true,
      message: "Candidate recommendations generated successfully",
      data,
    });
  } catch (error) {
    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.message,
    });
  }
};
