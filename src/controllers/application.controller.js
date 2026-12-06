import * as applicationService from "../services/application.service.js";
import { processResume } from "../services/nlp.service.js";
import User from "../models/user.model.js";
import { matchStudentSkills } from "../services/nlp.service.js";

export const submitApplication = async (req, res, next) => {
  try {
    const application = await applicationService.createOrUpdateApplication(
      req.user.id,
      req.body
    );
    res.status(201).json({
      success: true,
      message: "Application submitted successfully",
      application,
    });
  } catch (err) {
    next(err);
  }
};

export const getTrackingStatus = async (req, res, next) => {
  try {
    const data = await applicationService.getMyApplicationStatus(req.user.id);
    res.status(200).json({ success: true, ...data });
  } catch (err) {
    next(err);
  }
};

export const getInterviewSlot = async (req, res, next) => {
  try {
    const data = await applicationService.getMyInterviewDetails(req.user.id);
    res.status(200).json({ success: true, ...data });
  } catch (err) {
    next(err);
  }
};

export const analyzeResume = async (req, res, next) => {
  try {
    const result = await processResume({
      studentId: req.user.id,
      file: req.file,
    });

    return res.status(200).json({
      success: true,
      message: "Resume analyzed successfully",
      result,
    });
  } catch (error) {
    next(error);
  }
};

export const matchMySkills = async (req, res, next) => {
  try {
    const { society } = req.body;

    if (!society || typeof society !== "string") {
      return res.status(400).json({
        success: false,
        message: "Please provide a valid society name",
      });
    }

    const student = await User.findById(req.user.id).select("skills");

    if (!student) {
      return res.status(404).json({
        success: false,
        message: "Student not found",
      });
    }

    if (!student.skills || student.skills.length === 0) {
      return res.status(400).json({
        success: false,
        message: "No skills found in your profile. Add your skills first.",
      });
    }

    const result = await matchStudentSkills({
      studentSkills: student.skills,
      society,
    });

    return res.status(200).json({
      success: true,
      message: "Skill matching completed successfully",
      result,
    });
  } catch (error) {
    next(error);
  }
};