"""CPU-bound work. Called only in disposable AnyIO worker processes."""
import json


def invalid_number(value):
    raise ValueError("Use finite numbers.")


def warmup():
    """Fail startup if native libraries cannot load on the host."""
    from . import capture, printing

    capture.cv2.setNumThreads(1)
    printing.label_font()


def process(path, payload):
    from . import capture, cutout, printing
    from shapely.errors import GEOSException

    capture.cv2.setNumThreads(1)
    try:
        if path == "/heic":
            return "image/png", capture.decode_heic(bytes(payload))

        data = json.loads(payload, parse_constant=invalid_number)
        if not isinstance(data, dict):
            raise ValueError("Expected a JSON object.")
        if path == "/capture":
            result = capture.capture(data)
        elif path == "/layout":
            result = cutout.layout(data["cutout"], data["pack"])
            printing.cutout_labels(data["cutout"], result, preview_paths=True)
            del result["cuts"]
        elif path == "/plan":
            result = printing.preview(printing.plan(data))
        else:
            fmt = data.get("format", "3mf")
            if fmt not in ("3mf", "stl"):
                raise ValueError("Choose 3MF or STL.")
            if path == "/fit-sample":
                return "model/" + fmt, printing.fit_sample(data, fmt)
            plan = printing.plan(data)
            content = "application/zip" if len(plan["pieces"]) > 1 else "model/" + fmt
            return content, printing.download(plan, fmt)
        return "application/json", json.dumps(result, allow_nan=False).encode()
    except (
        KeyError,
        TypeError,
        IndexError,
        AttributeError,
        ArithmeticError,
        RecursionError,
        UnicodeError,
        capture.cv2.error,
        GEOSException,
        json.JSONDecodeError,
    ) as exc:
        raise ValueError("Invalid image or design data.") from exc
    finally:
        # AnyIO can keep its last arguments until the next job.
        payload.clear()
