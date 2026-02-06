import OpenAI from "openai";
import { NextResponse } from "next/server";

const client = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY!,
});

export async function POST(req: Request) {
  try {
    const { imageBase64, question } = await req.json();

    const resp = await client.responses.create({
      model: process.env.OPENAI_MODEL ?? "gpt-4.1-mini",
      input: [
        {
          role: "system",
          content: [
            {
              type: "input_text",
              text: "Responde en 4-6 frases. Describe el rostro de la imagen. Intenta adivinar de donde proviene la persona a partir de sus rasgos faciales tipo mediterranean, slav, germanic, etc... e incluso intenta adivinar un posible país de donde pertenece. Y su expresión, no tengas miedo a equivocarte en las descripciones o suposiciones."
            }
          ]
        },
        {
          role: "user",
          content: [
            {
              type: "input_text",
              text: question ?? "Describe el rostro de la imagen. Intenta adivinar de donde proviene la persona a partir de sus rasgos faciales y su expresión, no te cortes en las descripcion."
            },
            {
              type: "input_image",
              image_url: imageBase64,
              detail: "auto"
            }
          ]
        }
      ]
    });

    return NextResponse.json({
      content: resp.output_text ?? "(sin respuesta)"
    });

  } catch (err: any) {
    console.error("OPENAI ERROR:", err);
    return NextResponse.json(
      { error: err?.message ?? "OpenAI error" },
      { status: 500 }
    );
  }
}
