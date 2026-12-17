import io
import unittest
from unittest.mock import patch, Mock

import cv2
import numpy as np
from fastapi import HTTPException, UploadFile

import app


class ChallengeTests(unittest.IsolatedAsyncioTestCase):
    async def test_health_checks_model_readiness(self):
        with patch.object(app, "models", return_value=(None, None)):
            self.assertEqual(await app.health(), {"status": "ok"})
        with patch.object(app, "models", side_effect=HTTPException(503, "missing model")):
            with self.assertRaises(HTTPException) as error:
                await app.health()
            self.assertEqual(error.exception.status_code, 503)

    async def asyncSetUp(self):
        self.clock = 10000.0
        timer = patch.object(app, "monotonic", side_effect=lambda: self.clock)
        timer.start()
        self.addCleanup(timer.stop)
        self.key = (await app.start("identify"))["challenge"]
        self.frame = cv2.imencode(".jpg", np.zeros((240, 320, 3), np.uint8))[1].tobytes()
        self.vector = np.eye(1, 128)[0]

    async def send(self, pose, vector=None, elapsed=.35):
        self.clock += elapsed
        with patch.object(app, "observe", return_value=(pose, self.vector if vector is None else vector)):
            return await app.advance(self.key, UploadFile(io.BytesIO(self.frame)))

    async def test_order_static_and_one_use(self):
        self.assertEqual(app.sessions[self.key]["index"], 0)
        for _ in range(8):
            step = await self.send("front")
        self.assertIn(step["pose"], ("left", "right"))
        self.assertEqual(step["completed"], 1)
        wrong = "left" if step["pose"] == "right" else "right"
        for _ in range(2):
            response = await self.send(wrong)
            self.assertEqual(response["pose"], step["pose"])
            self.assertIn("Hãy quay sang", response["hint"])
        self.assertEqual(app.sessions[self.key]["index"], 1)
        for completed, pose in [(2, step["pose"]), (3, wrong)]:
            await self.send(pose)
            result = await self.send(pose)
            self.assertEqual(result["completed"], completed)
        with self.assertRaises(HTTPException):
            await app.consume("enroll", result)
        self.assertEqual(await app.consume("identify", result), self.vector.tolist())
        with self.assertRaises(HTTPException):
            await app.consume("identify", result)

    async def test_person_changes(self):
        await self.send("front")
        with self.assertRaises(HTTPException):
            await self.send("front", np.roll(self.vector, 1))
        self.assertNotIn(self.key, app.sessions)

    async def test_side_view_keeps_frontal_identity_sample(self):
        await self.send("front")
        step = await self.send("front")
        side_vector = self.vector * .3 + np.roll(self.vector, 1) * np.sqrt(1 - .3**2)
        first_side = step["pose"]
        second_side = "left" if first_side == "right" else "right"
        for pose in (first_side, first_side, second_side, second_side):
            result = await self.send(pose, side_vector)
        self.assertEqual(result["completed"], 3)
        self.assertEqual(await app.consume("identify", result), self.vector.tolist())

    async def test_face_lost(self):
        await self.send("front")
        with patch.object(app, "observe", return_value=None):
            for _ in range(7):
                self.clock += .1
                result = await app.advance(self.key, UploadFile(io.BytesIO(self.frame)))
                self.assertEqual(result["completed"], 0)
            with self.assertRaises(HTTPException):
                await app.advance(self.key, UploadFile(io.BytesIO(self.frame)))
        self.assertNotIn(self.key, app.sessions)

    async def test_short_hold_tolerates_one_uncertain_frame(self):
        self.assertEqual((await self.send("front", elapsed=.1))["completed"], 0)
        self.assertEqual((await self.send("front", elapsed=.1))["completed"], 0)
        self.assertEqual((await self.send(None, elapsed=.1))["completed"], 0)
        self.assertEqual((await self.send("front", elapsed=.2))["completed"], 1)

    async def test_wrong_direction_resets_hold_but_keeps_completed_steps(self):
        await self.send("front")
        step = await self.send("front")
        target = step["pose"]
        wrong = "left" if target == "right" else "right"
        await self.send(target, elapsed=.1)
        await self.send(wrong, elapsed=.1)
        self.assertEqual((await self.send(target, elapsed=.1))["completed"], 1)
        self.assertEqual((await self.send(target, elapsed=.35))["completed"], 2)

    async def test_slow_camera_frames_can_still_finish_a_correct_hold(self):
        await self.send("front", elapsed=1)
        self.assertEqual((await self.send("front", elapsed=1))["completed"],1)

    def test_light_turn_threshold_and_direction(self):
        for value, expected in [(0, "front"), (.12, "front"), (.13, None), (.14, "left"), (.17, "left"), (-.17, "right")]:
            self.assertEqual(app.classify_pose(value), expected)

    def test_wrong_pose_skips_embedding_and_tilt_is_not_a_turn(self):
        detector, recognizer = Mock(), Mock()
        face = np.zeros(15, dtype=np.float32)
        # Eye line tilted by 45 degrees; nose centered along that eye line.
        face[4:8] = [80, 80, 120, 120]
        face[8:10] = [90, 110]
        detector.detect.return_value = (None, np.array([face]))
        with patch.object(app, "models", return_value=(detector, recognizer)):
            self.assertEqual(app.observe(np.zeros((240, 320, 3), np.uint8), target="right"), ("front", None))
        recognizer.feature.assert_not_called()

    def test_light_turn_is_relative_to_initial_neutral_pose(self):
        self.assertEqual(app.classify_pose(-.05, baseline=.10), "right")
        self.assertEqual(app.classify_pose(.10, baseline=.10), "front")

    def test_quality_hints_for_distance_and_lighting(self):
        detector, recognizer = Mock(), Mock()
        face=np.zeros(15,dtype=np.float32)
        face[:4]=[0,0,100,100]
        face[4:8]=[40,40,50,40]
        detector.detect.return_value=(None,np.array([face]))
        with patch.object(app,"models",return_value=(detector,recognizer)):
            result=app.observe(np.full((240,320,3),128,np.uint8),details=True)
            self.assertIn("gần camera",result[2]["hint"])
            face[4:8]=[30,40,70,40]
            detector.detect.return_value=(None,np.array([face]))
            result=app.observe(np.zeros((240,320,3),np.uint8),details=True)
            self.assertIn("hơi tối",result[2]["hint"])
        recognizer.feature.assert_not_called()
