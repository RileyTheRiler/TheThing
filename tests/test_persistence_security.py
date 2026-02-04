
import unittest
import os
import shutil
import sys
from unittest.mock import Mock, MagicMock

# Add src to sys.path explicitly to be sure
sys.path.append(os.path.join(os.getcwd(), 'src'))

from systems.persistence import SaveManager

class TestPersistenceSecurity(unittest.TestCase):
    def setUp(self):
        self.save_dir = "tests/test_saves"
        if os.path.exists(self.save_dir):
            shutil.rmtree(self.save_dir)
        self.save_manager = SaveManager(save_dir=self.save_dir)
        # Mock GameState
        self.game_state = Mock()
        self.game_state.to_dict.return_value = {
            "turn": 1,
            "crew": [],
            "player_location": (0, 0)
        }

    def tearDown(self):
        if os.path.exists(self.save_dir):
            shutil.rmtree(self.save_dir)

    def test_save_slot_path_traversal(self):
        # "subdir/evil" should now fail validation
        result = self.save_manager.save_game(self.game_state, "subdir/evil")
        self.assertFalse(result, "Should return False for path traversal attempt")
        self.assertFalse(os.path.exists(os.path.join(self.save_dir, "evil.json")))
        self.assertFalse(os.path.exists(os.path.join(self.save_dir, "subdir/evil.json")))

    def test_save_slot_special_chars(self):
        # "save!@#$" should now fail validation
        result = self.save_manager.save_game(self.game_state, "save!@#$")
        self.assertFalse(result, "Should return False for special chars")
        self.assertFalse(os.path.exists(os.path.join(self.save_dir, "save!@#$.json")))

    def test_valid_save_slot(self):
        # "save_1" should succeed
        result = self.save_manager.save_game(self.game_state, "save_1")
        self.assertTrue(result, "Should succeed for valid slot name")
        self.assertTrue(os.path.exists(os.path.join(self.save_dir, "save_1.json")))

    def test_load_game_validation(self):
        # load_game with invalid slot should return None
        result = self.save_manager.load_game("subdir/evil")
        self.assertIsNone(result, "Should return None for invalid load attempt")

    def test_get_slot_metadata_validation(self):
        # get_slot_metadata with invalid slot should return None
        result = self.save_manager.get_slot_metadata("subdir/evil")
        self.assertIsNone(result, "Should return None for invalid metadata attempt")
