export const testOutbox = {}; // used only by tests

export async function sendOtp(email, otp) {
    if (process.env.NODE_ENV === "test") {
        testOutbox[email] = otp;
        return;
    }
    const res = await fetch("https://api.brevo.com/v3/smtp/email", {
        method: "POST",
        headers: { "api-key": process.env.BREVO_API_KEY, "content-type": "application/json" },
        body: JSON.stringify({
            sender: { name: "FinTrack", email: process.env.SENDER_EMAIL },
            to: [{ email }],
            subject: "Your FinTrack OTP",
            textContent: `Your OTP is ${otp}. It expires in 10 minutes.`
        })
    });
    if (!res.ok) throw new Error(`Email failed: ${res.status}`);
}