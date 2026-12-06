import multer from "multer";
import path from "path";

const upload = multer({
  storage: multer.memoryStorage(),

  limits: {
    fileSize: 10 * 1024 * 1024,
  },

  fileFilter: (_req, file, cb) => {
    const extension = path
      .extname(file.originalname || "")
      .toLowerCase();

    if (
      extension !== ".pdf" ||
      !["application/pdf", "application/octet-stream"].includes(
        file.mimetype
      )
    ) {
      return cb(new Error("Only PDF resumes are allowed"));
    }

    cb(null, true);
  },
});

export const uploadResume = (req, res, next) => {
  upload.single("resume")(req, res, (error) => {
    if (error) {
      error.statusCode =
        error.code === "LIMIT_FILE_SIZE" ? 413 : 400;

      return next(error);
    }

    if (!req.file) {
      const missingFileError = new Error(
        "Please upload a resume PDF"
      );

      missingFileError.statusCode = 400;

      return next(missingFileError);
    }

    if (req.file.buffer.subarray(0, 5).toString() !== "%PDF-") {
      const invalidFileError = new Error(
        "Uploaded file is not a valid PDF"
      );

      invalidFileError.statusCode = 400;

      return next(invalidFileError);
    }

    next();
  });
};
