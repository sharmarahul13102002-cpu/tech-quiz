import { useAuth } from "@clerk/react";
import { useCallback } from "react";

const BASE_URL = `${import.meta.env.VITE_API_URL || "http://localhost:8080"}/api`;

// Generic request function
export const apiRequest = async (
    endpoint,
    method = "GET",
    body = null,
    token = null
) => {
    const options = {
        method,
        headers: {
            "Content-Type": "application/json",
        },
    };

    // Clerk token attach
    if (token) {
        options.headers.Authorization = `Bearer ${token}`;
    }

    if (body) {
        options.body = JSON.stringify(body);
    }

    const res = await fetch(`${BASE_URL}${endpoint}`, options);

    if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));

        throw new Error(
            errorData.message || "API Error"
        );
    }

    return res.json();
};


// ==========================================
// useApi
// ==========================================
export const useApi = () => {
    const { getToken } = useAuth();

    const request = useCallback(
        async (endpoint, method = "GET", body = null) => {
            const token = await getToken();

            return apiRequest(
                endpoint,
                method,
                body,
                token
            );
        },
        [getToken]
    );

    return { request };
};