import Certificate from "../model/Certificate.js";

// GET /api/admin/live/certificates   (admin only)
// Every certificate issued so far, newest first, with simple counts.
export const listCertificates = async (req, res) => {
  try {
    const rows = await Certificate.find().sort({ issuedAt: -1 }).limit(2000).lean();
    res.json({
      total: rows.length,
      byKind: {
        module: rows.filter((r) => r.kind === "module").length,
        streak: rows.filter((r) => r.kind === "streak").length,
        course: rows.filter((r) => r.kind === "course").length,
      },
      certificates: rows.map((r) => ({
        id: r._id,
        name: r.name,
        email: r.email,
        classGroup: r.classGroup,
        kind: r.kind,
        title: r.title,
        number: r.number,
        issuedAt: r.issuedAt,
      })),
    });
  } catch (err) {
    console.error("list certificates error:", err);
    res.status(500).json({ message: "Could not load the certificates" });
  }
};