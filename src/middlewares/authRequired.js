import jwt from "jsonwebtoken";

export function authRequired(req, res, next) {
    try {
        const h = req.headers.authorization || "";
        const token = h.startsWith("Bearer ") ? h.slice(7) : null;
        if (!token) return res.status(401).json({ message: "Unauthenticated" });

        const payload = jwt.verify(token, process.env.JWT_SECRET);
        const userId = payload?.id ?? payload?.uid; // chấp cả id hoặc uid
        if (!userId) return res.status(401).json({ message: "Invalid token payload" });

        req.user = { id: userId, role: payload?.role ?? null };
        next();
    } catch {
        return res.status(401).json({ message: "Invalid/expired token" });
    }
}
