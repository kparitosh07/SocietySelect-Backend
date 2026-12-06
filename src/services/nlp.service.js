const NLP_ML_BASE_URL = (
    process.env.NLP_ML_SERVICE_URL ||
    "https://societyselect-ai-ml-api.onrender.com"
).replace(/\/+$/, "");

const TIMEOUT = Number(process.env.NLP_ML_SERVICE_TIMEOUT) || 30000;

export const processResume = async ({ studentId, file }) => {
    if (!studentId || !file?.buffer) {
        throw new Error("Student ID and resume file are required");
    }

    const formData = new FormData();

    formData.append("student_id", String(studentId));

    const pdfBlob = new Blob([file.buffer], {
        type: "application/pdf",
    });

    formData.append(
        "file",
        pdfBlob,
        file.originalname || "resume.pdf"
    );

    let response;

    try {
        response = await fetch(
            `${NLP_ML_BASE_URL}/ml/process-resume`,
            {
                method: "POST",
                body: formData,
                signal: AbortSignal.timeout(TIMEOUT),
            }
        );
    } catch (error) {
        const serviceError = new Error(
            error.name === "TimeoutError"
                ? "NLP ML service request timed out"
                : "Unable to connect to NLP ML service"
        );

        serviceError.statusCode =
            error.name === "TimeoutError" ? 504 : 503;

        throw serviceError;
    }

    let data;

    try {
        data = await response.json();
    } catch {
        const error = new Error("Invalid response from NLP ML service");
        error.statusCode = 502;
        throw error;
    }

    if (!response.ok) {
        const error = new Error(
            data.detail || data.message || "Resume processing failed"
        );

        error.statusCode =
            response.status >= 400 && response.status < 500
                ? response.status
                : 502;

        throw error;
    }

    return data;
};

export const matchStudentSkills = async ({
    studentSkills,
    society,
}) => {
    if (!Array.isArray(studentSkills) || !society) {
        const error = new Error(
            "Student skills and society are required"
        );
        error.statusCode = 400;
        throw error;
    }

    const controller = new AbortController();

    const timeout = setTimeout(() => {
        controller.abort();
    }, TIMEOUT);

    let response;

    try {
        response = await fetch(
            `${NLP_ML_BASE_URL}/ml/match-skills`,
            {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                },
                body: JSON.stringify({
                    student_skills: studentSkills,
                    society,
                }),
                signal: controller.signal,
            }
        );
    } catch (error) {
        const serviceError = new Error(
            error.name === "AbortError"
                ? "NLP skill matching request timed out"
                : "Unable to connect to NLP ML service"
        );

        serviceError.statusCode =
            error.name === "AbortError" ? 504 : 503;

        throw serviceError;
    } finally {
        clearTimeout(timeout);
    }

    let data;

    try {
        data = await response.json();
    } catch {
        const error = new Error(
            "Invalid response from NLP ML service"
        );
        error.statusCode = 502;
        throw error;
    }

    if (!response.ok) {
        const error = new Error(
            data.detail || "Skill matching failed"
        );

        error.statusCode =
            response.status >= 400 && response.status < 500
                ? response.status
                : 502;

        throw error;
    }

    return data;
};

export const recommendCandidates = async ({
    candidates,
    society,
    topK = 10,
}) => {
    if (!Array.isArray(candidates) || !society) {
        const error = new Error(
            "Candidates and society are required"
        );
        error.statusCode = 400;
        throw error;
    }

    if (!candidates.length) {
        const error = new Error("No candidates available for recommendation");
        error.statusCode = 400;
        throw error;
    }

    const controller = new AbortController();

    const timeout = setTimeout(() => {
        controller.abort();
    }, TIMEOUT);

    let response;

    try {
        response = await fetch(
            `${NLP_ML_BASE_URL}/ml/recommend`,
            {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                },
                body: JSON.stringify({
                    candidates,
                    society,
                    top_k: topK,
                }),
                signal: controller.signal,
            }
        );
    } catch (error) {
        const serviceError = new Error(
            error.name === "AbortError"
                ? "Candidate recommendation request timed out"
                : "Unable to connect to NLP ML service"
        );

        serviceError.statusCode =
            error.name === "AbortError" ? 504 : 503;

        throw serviceError;
    } finally {
        clearTimeout(timeout);
    }

    let data;

    try {
        data = await response.json();
    } catch {
        const error = new Error(
            "Invalid response from NLP ML service"
        );
        error.statusCode = 502;
        throw error;
    }

    if (!response.ok) {
        const error = new Error(
            data.detail || "Candidate recommendation failed"
        );

        error.statusCode =
            response.status >= 400 && response.status < 500
                ? response.status
                : 502;

        throw error;
    }

    return data;
};
