"use client";

import { useState, type FormEvent } from "react";
import { motion } from "framer-motion";

// Workaround for framer-motion TypeScript typings mismatch in this project
const MotionDiv: any = motion.div;
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

type Mode = "register" | "login";

type Message = {
  type: "success" | "error";
  text: string;
};

export default function AuthForm() {
  const router = useRouter();
  const supabase = createClient();
  const [mode, setMode] = useState<Mode>("register");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<Message | null>(null);

  function setCustomAuthCookie() {
    document.cookie = "custom_auth=1; path=/; max-age=86400";
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setMessage(null);

    if (!supabase) {
      setMessage({ type: "error", text: "Authentication service is temporarily unavailable." });
      setLoading(false);
      return;
    }

    if (mode === "register") {
      const { error } = await supabase
        .from("my_users")
        .insert([{ name, email, password, created_at: new Date().toISOString() }]);

      if (error) {
        setMessage({ type: "error", text: error.message });
      } else {
        setCustomAuthCookie();
        setMessage({ type: "success", text: "Registration successful." });
        setName("");
        setEmail("");
        setPassword("");
        router.replace("/dashboard");
      }
    } else {
      const { data, error } = await supabase
        .from("my_users")
        .select("*")
        .eq("email", email)
        .maybeSingle();

      if (error) {
        setMessage({ type: "error", text: error.message });
      } else if (!data) {
        setMessage({ type: "error", text: "No account found with that email." });
      } else if (data.password === password) {
        setCustomAuthCookie();
        setMessage({ type: "success", text: "Login successful." });
        setPassword("");
        router.replace("/dashboard");
      } else {
        setMessage({ type: "error", text: "Invalid email or password." });
      }
    }

    setLoading(false);
  }

  return (
    <MotionDiv className="amogh-auth-card w-full max-w-[460px] rounded-[22px] border border-[#3B82F6]/30 bg-[#080f22]/82 p-7 shadow-[inset_0_1px_0_rgba(255,255,255,0.14),0_28px_72px_rgba(3,5,10,0.82)] backdrop-blur-md sm:p-8">
      <div className="text-left">
        <p className="amogh-auth-eyebrow flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#3B82F6]">
          <span aria-hidden="true" className="inline-block h-1.5 w-1.5 rotate-45 bg-[#38BDF8] shadow-[0_0_8px_#38BDF8]" />
          Secure Account Access
        </p>
        <h2 className="mt-2.5 text-[28px] font-bold leading-[1.12] tracking-[-0.025em] text-white">
          {mode === "register" ? "Create your account" : "Welcome back"}
        </h2>
        <p className="amogh-auth-sub mt-2 text-[13.5px] leading-relaxed text-[#94A3B8]">
          Sign in or create an account to access your trading desk.
        </p>
      </div>

      <div className="amogh-auth-tabs mt-6 grid grid-cols-2 gap-1.5 rounded-[12px] border border-white/[0.10] bg-[#040711]/85 p-1">
        <button
          type="button"
          onClick={() => {
            setMode("register");
            setMessage(null);
          }}
          className={`rounded-[9px] px-4 py-2 text-[13px] font-semibold transition-colors ${
            mode === "register"
              ? "amogh-auth-tab-active bg-gradient-to-r from-[#1D63FF] to-[#3B82F6] text-white shadow-[0_0_16px_rgba(37,99,235,0.45)]"
              : "amogh-auth-tab-idle text-[#94A3B8] hover:text-white"
          }`}
        >
          Register
        </button>
        <button
          type="button"
          onClick={() => {
            setMode("login");
            setMessage(null);
          }}
          className={`rounded-[9px] px-4 py-2 text-[13px] font-semibold transition-colors ${
            mode === "login"
              ? "amogh-auth-tab-active bg-gradient-to-r from-[#1D63FF] to-[#3B82F6] text-white shadow-[0_0_16px_rgba(37,99,235,0.45)]"
              : "amogh-auth-tab-idle text-[#94A3B8] hover:text-white"
          }`}
        >
          Login
        </button>
      </div>

      <form onSubmit={handleSubmit} className="mt-6 space-y-4">
        {mode === "register" && (
          <Field
            label="Name"
            type="text"
            value={name}
            onChange={setName}
            placeholder="Your name"
            autoComplete="name"
            required
          />
        )}

        <Field
          label="Email"
          type="email"
          value={email}
          onChange={setEmail}
          placeholder="you@email.com"
          autoComplete="email"
          required
        />

        <Field
          label="Password"
          type="password"
          value={password}
          onChange={setPassword}
          placeholder="••••••••"
          autoComplete={mode === "register" ? "new-password" : "current-password"}
          required
        />

        {message && (
          <p
            aria-live="polite"
            className={`rounded-2xl border px-4 py-2.5 text-[13px] ${
              message.type === "success"
                ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                : "border-rose-500/30 bg-rose-500/10 text-rose-300"
            }`}
          >
            {message.text}
          </p>
        )}

        <button
          type="submit"
          disabled={loading}
          className="cta-blue mt-2 w-full py-3.5 text-[14px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#93C5FD] disabled:cursor-not-allowed disabled:opacity-50"
        >
          {loading ? "Please wait…" : mode === "register" ? "Register" : "Login"}
        </button>
      </form>
    </MotionDiv>
  );
}

function Field({
  label,
  type,
  value,
  onChange,
  placeholder,
  autoComplete,
  required,
}: {
  label: string;
  type: string;
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  autoComplete?: string;
  required?: boolean;
}) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-[11px] font-semibold uppercase tracking-[0.12em] text-[#94A3B8]">
        {label}
      </span>
      <input
        type={type}
        name={type === "email" ? "email" : type === "password" ? "password" : "name"}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        autoComplete={autoComplete}
        spellCheck={type === "email" ? false : undefined}
        required={required}
        className="amogh-auth-input w-full rounded-[10px] border border-[#3B82F6]/25 bg-[#040711]/70 px-4 py-3 text-[14px] text-white outline-none transition-colors placeholder:text-[#475569] focus-visible:border-[#3B82F6] focus-visible:ring-2 focus-visible:ring-[#2563EB]/45"
      />
    </label>
  );
}
