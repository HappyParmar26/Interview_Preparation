const { GoogleGenAI, Type } = require("@google/genai")
const { z } = require("zod")
const puppeteer = require("puppeteer")

const ai = new GoogleGenAI({
    apiKey: process.env.GOOGLE_API_KEY
})

const interviewReportSchema = z.object({
    matchScore: z.number().min(0).max(100).describe("A score between 0 and 100 indicating how well the candidate's profile matches the job describe"),
    technicalQuestions: z.array(z.object({
        question: z.string().min(1).describe("The technical question can be asked in the interview"),
        intention: z.string().min(1).describe("The intention of interviewer behind asking this question"),
        answer: z.string().min(1).describe("How to answer this question, what points to cover, what approach to take etc.")
    })).min(5).describe("Technical questions that can be asked in the interview along with their intention and how to answer them"),
    behavioralQuestions: z.array(z.object({
        question: z.string().min(1).describe("The technical question can be asked in the interview"),
        intention: z.string().min(1).describe("The intention of interviewer behind asking this question"),
        answer: z.string().min(1).describe("How to answer this question, what points to cover, what approach to take etc.")
    })).min(5).describe("Behavioral questions that can be asked in the interview along with their intention and how to answer them"),
    skillGaps: z.array(z.object({
        skill: z.string().min(1).describe("The skill which the candidate is lacking"),
        severity: z.enum(["low", "medium", "high"]).describe("The severity of this skill gap, i.e. how important is this skill for the job and how much it can impact the candidate's chances")
    })).min(3).describe("List of skill gaps in the candidate's profile along with their severity"),
    preparationPlan: z.array(z.object({
        day: z.number().describe("The day number in the preparation plan, starting from 1"),
        focus: z.string().min(1).describe("The main focus of this day in the preparation plan, e.g. data structures, system design, mock interviews etc."),
        tasks: z.array(z.string().min(1)).min(2).describe("List of tasks to be done on this day to follow the preparation plan, e.g. read a specific book or article, solve a set of problems, watch a video etc.")
    })).min(7).describe("A day-wise preparation plan for the candidate to follow in order to prepare for the interview effectively"),
    title: z.string().min(1).describe("The title of the job for which the interview report is generated"),
})

const questionSchema = {
    type: Type.OBJECT,
    required: ["question", "intention", "answer"],
    propertyOrdering: ["question", "intention", "answer"],
    properties: {
        question: { type: Type.STRING, description: "A likely interview question for this job." },
        intention: { type: Type.STRING, description: "Why the interviewer asks this question." },
        answer: { type: Type.STRING, description: "A strong candidate answer with practical talking points." }
    }
}

const interviewReportResponseSchema = {
    type: Type.OBJECT,
    required: ["title", "matchScore", "technicalQuestions", "behavioralQuestions", "skillGaps", "preparationPlan"],
    propertyOrdering: ["title", "matchScore", "technicalQuestions", "behavioralQuestions", "skillGaps", "preparationPlan"],
    properties: {
        title: {
            type: Type.STRING,
            description: "Short job title inferred from the job description."
        },
        matchScore: {
            type: Type.NUMBER,
            minimum: 0,
            maximum: 100,
            description: "Candidate match score from 0 to 100."
        },
        technicalQuestions: {
            type: Type.ARRAY,
            minItems: "5",
            description: "At least 5 technical interview questions.",
            items: questionSchema
        },
        behavioralQuestions: {
            type: Type.ARRAY,
            minItems: "5",
            description: "At least 5 behavioral interview questions.",
            items: questionSchema
        },
        skillGaps: {
            type: Type.ARRAY,
            minItems: "3",
            description: "At least 3 missing or weak skills compared to the job description.",
            items: {
                type: Type.OBJECT,
                required: ["skill", "severity"],
                propertyOrdering: ["skill", "severity"],
                properties: {
                    skill: { type: Type.STRING },
                    severity: {
                        type: Type.STRING,
                        format: "enum",
                        enum: ["low", "medium", "high"]
                    }
                }
            }
        },
        preparationPlan: {
            type: Type.ARRAY,
            minItems: "7",
            description: "At least 7 days of preparation tasks.",
            items: {
                type: Type.OBJECT,
                required: ["day", "focus", "tasks"],
                propertyOrdering: ["day", "focus", "tasks"],
                properties: {
                    day: { type: Type.NUMBER },
                    focus: { type: Type.STRING },
                    tasks: {
                        type: Type.ARRAY,
                        minItems: "2",
                        items: { type: Type.STRING }
                    }
                }
            }
        }
    }
}

async function generateInterviewReport(resume, selfDescription, jobDescription ) {


    const prompt = `Generate a complete interview preparation report.

Return every required field in the response schema.
Do not leave any array empty.
Use the job description as the target role and compare it against the resume and self description.

Required content:
- technicalQuestions: exactly 5 role-specific technical questions, each with intention and answer.
- behavioralQuestions: exactly 5 behavioral questions, each with intention and answer.
- skillGaps: exactly 3 skill gaps with severity low, medium, or high.
- preparationPlan: exactly 7 days, each day with at least 2 concrete tasks.

Candidate resume:
${resume || "No resume provided."}

Candidate self description:
${selfDescription || "No self description provided."}

Target job description:
${jobDescription}
`

    const response = await ai.models.generateContent({
        model: "gemini-3-flash-preview",
        contents: prompt,
        config: {
            responseMimeType: "application/json",
            responseSchema: interviewReportResponseSchema,
        }
    })

    const parsedResponse = JSON.parse(response.text || "{}")
    return interviewReportSchema.parse(parsedResponse)


}

async function generatePdfFromHtml(htmlContent) {
    const browser = await puppeteer.launch()
    const page = await browser.newPage();
    await page.setContent(htmlContent, { waitUntil: "networkidle0" })

    const pdfBuffer = await page.pdf({
        format: "A4", margin: {
            top: "20mm",
            bottom: "20mm",
            left: "15mm",
            right: "15mm"
        }
    })

    await browser.close()

    return pdfBuffer
}

async function generateResumePdf({resume, selfDescription, jobDescription}){

    const resumePdfSchema = z.object({
        html: z.string().describe("The HTML content of the resume which can be converted to PDF using any library like puppeteer")
    })

    const prompt = `Generate resume for a candidate with the following details:
                        Resume: ${resume}
                        Self Description: ${selfDescription}
                        Job Description: ${jobDescription}

                        the response should be a JSON object with a single field "html" which contains the HTML content of the resume which can be converted to PDF using any library like puppeteer.
                        The resume should be tailored for the given job description and should highlight the candidate's strengths and relevant experience. The HTML content should be well-formatted and structured, making it easy to read and visually appealing.
                        The content of resume should be not sound like it's generated by AI and should be as close as possible to a real human-written resume.
                        you can highlight the content using some colors or different font styles but the overall design should be simple and professional.
                        The content should be ATS friendly, i.e. it should be easily parsable by ATS systems without losing important information.
                        The resume should not be so lengthy, it should ideally be 1-2 pages long when converted to PDF. Focus on quality rather than quantity and make sure to include all the relevant information that can increase the candidate's chances of getting an interview call for the given job description.
                    `

    const response = await ai.models.generateContent({
        model: "gemini-3-flash-preview",
        contents: prompt,
        config: {
            responseMimeType: "application/json",
            responseSchema: {
                type: Type.OBJECT,
                required: ["html"],
                properties: {
                    html: {
                        type: Type.STRING,
                        description: "Complete HTML content for the generated resume."
                    }
                }
            },
        }
    })


    const jsonContent = JSON.parse(response.text)

    const pdfBuffer = await generatePdfFromHtml(jsonContent.html)

    return pdfBuffer
}

module.exports = { generateInterviewReport , generateResumePdf}
