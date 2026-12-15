const express = require("express");
const app = express();
const {dbConnect} = require("./config/database")
const {cloudinaryConnect} = require("./config/cloudinary")
const EasySignRoutes = require("./routes/EasySign")
const cookieParser = require("cookie-parser");
const cors = require("cors");
const { startReviewWorker } = require("./ai/reviewJobs");


require("dotenv").config();

const PORT = process.env.PORT || 3000;

// Middlewares
app.use(express.json());
app.use(cookieParser());
app.use(cors({
  origin: process.env.CLIENT_ORIGIN || 'http://localhost:5173',
  credentials: true, // if you're using cookies / auth
}));


dbConnect();
cloudinaryConnect();

//Mounting routes
app.use("/api/v1/easysign", EasySignRoutes);

app.get("/health", (req, res) => res.json({ ok: true }));

const server = app.listen(PORT,()=>{
    console.log(`App is Running at Port ${PORT}`);
})

// The review worker runs in the same process by default. Set
// RUN_WORKER=false to run the API alone and the worker elsewhere.
const worker = process.env.RUN_WORKER === "false" ? null : startReviewWorker();

async function shutdown(signal) {
    console.log(`${signal} received, shutting down`);
    server.close();
    if (worker) await worker.stop(); // let in-flight reviews finish
    process.exit(0);
}
process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));