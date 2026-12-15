const express = require("express");
const app = express();
const {dbConnect} = require("./config/database")
const {cloudinaryConnect} = require("./config/cloudinary")
const EasySignRoutes = require("./routes/EasySign")
const cookieParser = require("cookie-parser");
const cors = require("cors");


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

app.listen(PORT,()=>{
    console.log(`App is Running at Port ${PORT}`);
})