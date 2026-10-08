import axios from "axios";
import { useAuth } from "@clerk/react";

const BASE_URL = `${import.meta.env.VITE_API_URL || "http://localhost:8080"}/api`;

// Axios Instance
const apiClient = axios.create({
  baseURL: BASE_URL,
  headers: {
    "Content-Type": "application/json",
  },
});

export const useApi = () => {
  const { getToken } = useAuth();

  const request = async (endpoint, method = "GET", body = null) => {
    try {
      // Get Clerk authentication token
      const token = await getToken();

      const config = {
        url: endpoint,
        method: method.toUpperCase(),
        data: body,
        headers: token
          ? {
              Authorization: `Bearer ${token}`,
            }
          : {},
      };

      console.log("========== API REQUEST ==========");

      console.log("URL:", `${BASE_URL}${endpoint}`);
      console.log("METHOD:", method.toUpperCase());
      console.log("BODY:", body);

      console.log("=================================");

      const response = await apiClient(config);

      console.log("========== API RESPONSE ==========");
      console.log(response.data);
      console.log("==================================");

      return response.data;
    } catch (error) {
      console.error("========== AXIOS API ERROR ==========");

      console.error("Status:", error.response?.status);

      console.error(
        "Backend Response:",
        error.response?.data
      );

      console.error(
        "Error Message:",
        error.response?.data?.message || error.message
      );

      console.error(
        "Endpoint:",
        endpoint
      );

      console.error(
        "Method:",
        method
      );

      console.error("====================================");

      // Backend ka actual message preserve karo
      const backendMessage =
        error.response?.data?.message ||
        error.response?.data?.error ||
        error.response?.data?.msg;

      if (backendMessage) {
        throw new Error(backendMessage);
      }

      // 400
      if (error.response?.status === 400) {
        throw new Error(
          "Bad Request (400). Please check the submitted data."
        );
      }

      // 401
      if (error.response?.status === 401) {
        throw new Error(
          "Unauthorized. Please login again."
        );
      }

      // 403
      if (error.response?.status === 403) {
        throw new Error(
          "You are not authorized to perform this action."
        );
      }

      // 404
      if (error.response?.status === 404) {
        throw new Error(
          "API endpoint not found."
        );
      }

      // 500+
      if (error.response?.status >= 500) {
        throw new Error(
          "Server error. Please try again later."
        );
      }

      throw new Error(
        error.message || "API Error"
      );
    }
  };

  return {
    request,
  };
};