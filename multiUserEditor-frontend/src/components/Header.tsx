import React, {useEffect, useState} from "react";
import axios from "axios";
import {Box, Chip, Typography} from "@mui/material";

const Header: React.FC = () => {
    const [running, setRunning] = useState(false);

    useEffect(() => {
        async function checkHealth() {
            try {
                const response = await axios.get("http://localhost:3002/health");
                setRunning(response.data.ok);
            } catch {
                setRunning(false);
            }
        }

        checkHealth()
    }, []);

    return (
        <Box
            component="header"
            sx={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                px: 3,
                py: 1.5,
                bgcolor: "#1e3a8a",
                color: "white",
                textAlign: "left"
            }}
        >
            <Typography variant="h5" component="h1" sx={{color: "white", m: 0, fontSize: "1.4rem"}}>
                Multi-User-Editor
            </Typography>
            <Chip
                size="small"
                label={running ? "Backend: läuft" : "Backend: läuft nicht"}
                sx={{
                    bgcolor: "transparent",
                    color: "white",
                    "& .MuiChip-label": {pl: 1},
                    "&::before": {
                        content: '""',
                        width: 10,
                        height: 10,
                        ml: 1,
                        borderRadius: "50%",
                        bgcolor: running ? "#4caf50" : "#f44336"
                    }
                }}
            />
        </Box>
    );
};
export default Header;